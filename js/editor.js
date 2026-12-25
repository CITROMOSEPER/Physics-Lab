'use strict';
// The board: drawing it, and taking hold of what is on it.
//
// Built for touch first, and just as good with a mouse, a pen and a keyboard (gestures from Whiteboard):
//   one finger      on a part: move it, or, while it runs, pull on it · on an end or a joint: move that
//   tap             select, open or close a tap by its handle · tap empty board: deselect
//   double tap      on a part: edit its values · on empty board: paste there
//   press and hold  on a part: its menu · on empty board: the board's menu
//   two fingers     pinch to zoom and pan · a quick two-finger tap undoes, three fingers redo
//   while dragging  tap with a second finger to turn what you hold
//   a stylus        works like a mouse; the hand resting on the screen is ignored while it writes
// Mouse: drag empty board to box-select, right/middle drag or Space+drag to pan, wheel to zoom.

const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable", "Segoe UI", system-ui, sans-serif';
const MIN_SCALE = 2, MAX_SCALE = 160, BASE_SCALE = 24;
const LONG_PRESS = 480;
const TAP_TOGETHER = 140, TAP_APART = 36, TAP_SPAN = 300;      // ms, px, px (multi-finger taps)
const JUMP = 60, JUMP_SPEED = 3;                                 // touch glitches: px, px/ms
const PINCH_MIN = 40;

const hexToRgb = (h) => {
  h = h.trim();
  if (h.startsWith('rgb')) return h.match(/[\d.]+/g).slice(0, 3).map(Number);
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mixes = new Map();
/** Between two colours: t of the second in the first. */
const mix = (a, b, t) => {
  t = Math.round(t * 40) / 40;
  const k = a + b + t;
  let r = mixes.get(k);
  if (!r) { const p = hexToRgb(a), q = hexToRgb(b); r = `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * t)).join(',')})`; if (mixes.size > 3000) mixes.clear(); mixes.set(k, r); }
  return r;
};

const PRINT_COLORS = { bg: '#ffffff', grid: 'rgba(0,0,0,0.16)', fg: '#111111', muted: '#444444', accent: '#0071e3', panel: '#ffffff', tip: '#fff', tipInk: '#111' };
const norm180 = (a) => { a = ((a % 360) + 360) % 360; return +(a > 180 ? a - 360 : a).toFixed(2); };

/** The other points a new part gets. */
const newPoints = (type) => (TYPES[type].pts || []).map((p) => p.slice());
const twoEnded = (p) => !p.sticker && TYPES[p.type].pts?.length === 1;
/** Poured in by hand rather than drawn: a material, once things have begun to move. */
const pours = (p, app) => !!p && !p.sticker && !!TYPES[p.type].fill && !app.atStart;
/** A ground about to be turned or mirrored: from now on its solid side goes with it. */
const settleGround = (c) => { if (c.props.turned) return; const P = pointsOf(c); if (P[0][0] > P[1][0]) setPoints(c, [P[1], P[0]]); c.props.turned = true; };
const drawnOne = (p) => !p.sticker && !!TYPES[p.type].drawn;
const setPoints = (c, P) => { const r = (v) => Math.round(v * 1e4) / 1e4; c.x = r(P[0][0]); c.y = r(P[0][1]); if (P.length > 1) c.q = P.slice(1).map(([x, y]) => [r(x - P[0][0]), r(y - P[0][1])]); };
/** A rope's points for as many pulleys as it has: new ones in an arch between its ends. */
const spread = (c) => { const e = c.q[c.q.length - 1], n = c.props.over || 0, L = Math.hypot(...e) || 1; return [...Array.from({ length: n }, (_, i) => { const t = (i + 1) / (n + 1); return [Math.round(e[0] * t * 2) / 2, Math.round((e[1] * t - Math.max(2, L * 0.4)) * 2) / 2]; }), e]; };
const Z = { lagrange: -1, dust: 0, water: 0, oil: 0, honey: 0, sand: 0, gravel: 0, jelly: 0, ground: 0, rail: 1, belt: 1, ring: 2, bar: 4, spring: 5, damper: 5, rope: 5, actuator: 5, force: 6, spread: 6, moment: 8, tap: 7, roller: 7, clamp: 7, motor: 7, twist: 7, anchor: 7, weld: 8, pin: 8, pen: 9 };
const zOf = (c) => Z[c.type] ?? 3;
const ICON_POINTS = { bar: [[3.6, 0]], rail: [[4, 0]], spring: [[4.4, 0]], damper: [[4, 0]], rope: [[2, -2.6], [4, 0]], actuator: [[4.4, 0]], belt: [[3.4, 0]], force: [[3, 0]], ground: [[4.4, 0]], plate: [[3.6, 0], [1.8, -2.4]], shape: [[2.6, -0.4], [3.4, 1.2], [1.4, 2.4], [0.9, 1.2], [-0.8, 1.5]], spread: [[3.4, 0]], ...Object.fromEntries(['water', 'oil', 'honey', 'sand', 'gravel', 'jelly'].map((k) => [k, k === 'sand' || k === 'gravel' ? [[1.8, -2], [3.6, 0]] : [[3.2, 0], [3.2, 2.2], [0, 2.2]]])) };
const DRAW_TOL = 0.07;                          // grid steps: how far a hand-drawn outline may be off once it is tidied
const ICON_PROPS = { dust: { r1: 0.9, r2: 1.7 }, block: { w: 0.32, h: 0.22 }, wheel: { r: 0.12 }, gear: { n: 12 }, ring: { n: 16, mod: 0.03 }, rope: { over: 1 },
  lens: { f: 13, D: 22 }, doublet: { f: 34, D: 22 }, mirror: { D: 20 }, curved: { f: 16, D: 22 }, splitter: { D: 20 }, polarizer: { D: 14 }, wave: { D: 14 }, filter: { D: 18 }, grating: { D: 18 }, screen: { w: 18 }, film: { D: 18, wedge: 20 }, slab: { w: 9, h: 24 }, prism: { L: 24 }, object: { h: 16 }, crystal: { w: 20, h: 16 } };

/** The box of a part by itself, without the picture it shows beside it (an instrument in optics). */
const ownBox = (c) => (TYPES[c.type].instrument && !TYPES[c.type].sheet ? coreBox(c) : worldBox(c));

/** What the parts draw with: lines and shapes in the board's colours, in grid steps. */
function makeG(ctx, C, o = {}) {
  const g = {
    ctx, lw: o.lw || 0.09, print: !!o.print, sel: false, fg: C.fg, bg: C.bg, muted: C.muted, on: C.accent,
    get soft() { return mix(C.bg, hexToRgb(g.fg).length ? g.fg : C.fg, 0.35); },
    /** a part's colour, thinned by the board's (so what lies behind is hidden) */
    tint(name, faint) { return o.print || !TINTS[name] ? C.bg : mix(C.bg, TINTS[name], faint ? 0.16 : 0.3); },
    load(el, spring) { return o.load ? o.load(el, spring) : null; },
    line(x1, y1, x2, y2, col, w = 1) { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.strokeStyle = col; ctx.lineWidth = g.lw * w; ctx.stroke(); },
    paint(col, fill) { if (fill) { ctx.fillStyle = fill; ctx.fill(); } ctx.strokeStyle = col; ctx.lineWidth = g.lw; ctx.stroke(); },
    poly(pts, col, close = false, fill = null) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); if (close) ctx.closePath(); g.paint(col, fill); },
    circle(x, y, r, col, fill = null) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); g.paint(col, fill); },
    roundRect(x, y, w, h, r, col, fill) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); g.paint(col, fill); },
    shape(build, col, fill = null) { ctx.beginPath(); build(ctx); g.paint(col, fill); },
    /* Lines of text filling a box (centred at cx, cy in the part's frame), turning with the part but
       always readable: turned upside down or mirrored, the same box reads the right way up, its
       justification following the side the text is anchored to. */
    textBlock(lines, cx, cy, W, H, lh, o = {}) {
      const m = ctx.getTransform(), unit = Math.hypot(m.a, m.b);
      let ang = Math.atan2(m.b, m.a), align = o.align || 'left';
      if (Math.cos(ang) < -0.5 || Math.sin(ang) > 0.5) { ang += Math.PI; if (align !== 'center') align = align === 'left' ? 'right' : 'left'; }
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.translate(m.a * cx + m.c * cy + m.e, m.b * cx + m.d * cy + m.f); ctx.rotate(ang);
      ctx.font = `${o.weight || 500} ${(o.size || 1) * unit}px ${FONT}`;
      ctx.fillStyle = o.color || g.fg;
      ctx.textAlign = align; ctx.textBaseline = 'middle';
      const x = align === 'left' ? -W / 2 : align === 'right' ? W / 2 : 0;
      lines.forEach((l, i) => ctx.fillText(l, x * unit, (-H / 2 + lh * (i + 0.5)) * unit));
      ctx.restore();
    },
    text(str, x, y, q = {}) {
      const m = ctx.getTransform(), unit = Math.hypot(m.a, m.b);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.font = `500 ${(q.size || 0.8) * unit}px ${FONT}`; ctx.fillStyle = q.color || g.fg; ctx.textAlign = q.align || 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(str, m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f);
      ctx.restore();
    },
  };
  return g;
}

/* A place for each part's label: beside it, wherever it hides the least of the other parts and labels.
   Gives a Map of id → { text, dx, dy (from the middle of the part's box) }. */
function placeLabels(comps, size, names) {
  const out = new Map(), dots = [], taken = [];
  const all = comps.filter((c) => TYPES[c.type]);
  for (const c of all) {
    const P = pointsOf(c), b = ownBox(c);
    if (TYPES[c.type].pts && c.type !== 'ground' && c.type !== 'plate' && !TYPES[c.type].drawn) { for (let i = 1; i < P.length; i++) { const n = Math.ceil(dist2(P[i], P[i - 1]) / 0.3); for (let k = 0; k <= n; k++) dots.push([P[i - 1][0] + ((P[i][0] - P[i - 1][0]) * k) / n, P[i - 1][1] + ((P[i][1] - P[i - 1][1]) * k) / n, c.id]); } }
    else { const n = clamp(Math.ceil((b[2] - b[0]) / 0.4), 1, 30), m = clamp(Math.ceil((b[3] - b[1]) / 0.4), 1, 30); for (let i = 0; i <= n; i++) for (let k = 0; k <= m; k++) dots.push([b[0] + ((b[2] - b[0]) * i) / n, b[1] + ((b[3] - b[1]) * k) / m, c.id]); }
  }
  for (const c of all) {
    const d = TYPES[c.type];
    if (d.annotation) continue;
    const text = [names && c.name, d.words ? WB.l10n?.t(d.label(c)) ?? d.label(c) : d.label && !(c.props.fixed && d.body && !d.gear && c.type !== 'bar') ? d.label(c) : ''].filter(Boolean).join('  ');
    if (!text) continue;
    const b = ownBox(c), P = pointsOf(c), w = textW(text, size), h = size * 1.15, cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, spots = [];
    if (d.pts && P.length === 2) {
      const L = dist2(P[0], P[1]) || 1, nx = -(P[1][1] - P[0][1]) / L, ny = (P[1][0] - P[0][0]) / L, wide = c.type === 'ground' ? 1.5 : c.type === 'spread' ? 1.8 : d.wide || 0.55, off = wide + (Math.abs(nx) * w + Math.abs(ny) * h) / 2;
      const side = ny > 0.01 || (Math.abs(ny) <= 0.01 && nx < 0) ? -1 : 1, mx = (P[0][0] + P[1][0]) / 2, my = (P[0][1] + P[1][1]) / 2;
      for (const t of [0, 0.2, -0.2]) for (const s of [side, -side]) spots.push([mx + (P[1][0] - P[0][0]) * t + nx * off * s, my + (P[1][1] - P[0][1]) * t + ny * off * s]);
    } else {
      if (d.body && b[2] - b[0] > w + 0.6 && b[3] - b[1] > h + (d.round || d.gear ? 1.6 : 0.4)) spots.push([cx, d.round || d.gear ? cy + (b[3] - b[1]) * 0.25 : cy]);
      spots.push([cx, b[1] - h * 0.7], d.kind && d.live ? [cx, b[1] - h * 0.7] : [cx, b[3] + h * 0.7], [b[2] + w / 2 + 0.3, cy], [b[0] - w / 2 - 0.3, cy]);
    }
    let best = null, least = Infinity;
    spots.forEach(([x, y], i) => {
      const r = [x - w / 2 - 0.1, y - h / 2, x + w / 2 + 0.1, y + h / 2];
      let cost = i * 0.4;
      for (const [px, py, id] of dots) if (px > r[0] && px < r[2] && py > r[1] && py < r[3] && !(id === c.id && !d.pts)) cost += 1;
      for (const q of taken) cost += 12 * Math.max(0, Math.min(r[2], q[2]) - Math.max(r[0], q[0])) * Math.max(0, Math.min(r[3], q[3]) - Math.max(r[1], q[1]));
      if (cost < least) { least = cost; best = [x, y, r]; }
    });
    taken.push(best[2]);
    out.set(c.id, { text, dx: best[0] - cx, dy: best[1] - cy });
  }
  return out;
}

class Editor {
  constructor(canvas, app) {
    this.cv = canvas;
    this.ctx = canvas.getContext('2d');
    this.app = app;
    this.scale = BASE_SCALE;
    this.ox = 0; this.oy = 0;
    this.sel = new Set();
    this.tool = 'select';
    this.drag = null;
    this.hover = null;
    this.placing = null;
    this.laser = { el: document.getElementById('laser'), trail: [] };
    this.touches = new Map();
    this.tap = null;
    this.lastTap = null;
    this.penDown = false; this.lastPen = -1e9;
    this.inertia = null;
    this.viewAnim = null;
    this.mouse = { sx: 0, sy: 0, inside: false };
    this.colors = {};
    this.most = { F: 1, v: 1 };       // what the colours and the arrows are measured against (it follows the motion)
    this.spaceDown = false;
    this.readColors();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.bind();
  }

  /* ---------------- view ---------------- */

  resize() {
    const r = this.cv.getBoundingClientRect();
    this.dpr = window.devicePixelRatio || 1;
    this.W = r.width; this.H = r.height;
    this.cv.width = Math.round(r.width * this.dpr);
    this.cv.height = Math.round(r.height * this.dpr);
    this.dirty = true;
  }

  readColors() {
    const cs = getComputedStyle(document.documentElement);
    const v = (n) => cs.getPropertyValue(n).trim();
    this.colors = {
      bg: v('--canvas'), paper: v('--canvas'), grid: v('--grid'), gridLine: v('--grid-line'), fg: v('--ink'), muted: v('--ink-2'), accent: v('--accent'),
      panel: v('--canvas'), tip: v('--tip'), tipInk: v('--tip-ink'),
    };
    // On a canvas of the other lightness than the theme's, the lines take the canvas's ink.
    const c = hexToRgb(this.colors.bg), dark = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] < 128;
    if (dark !== (document.documentElement.dataset.theme === 'dark')) Object.assign(this.colors, dark ? { fg: '#f5f5f7', muted: '#a1a1a6' } : { fg: '#1d1d1f', muted: '#6e6e73' });
    // A sheet, as in Whiteboard: what lies outside the page is tinted, the page has a fine edge.
    this.colors.outside = dark ? 'rgba(0, 0, 0, 0.32)' : 'rgba(96, 96, 104, 0.13)';
    this.colors.edge = dark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(0, 0, 0, 0.22)';
    this.dirty = true;
  }

  toWorld(sx, sy) { return [(sx - this.ox) / this.scale, (sy - this.oy) / this.scale]; }

  toScreen(wx, wy) { return [wx * this.scale + this.ox, wy * this.scale + this.oy]; }

  get zoom() { return this.scale / BASE_SCALE; }

  zoomAt(sx, sy, factor) {
    if (this.app.settings.zoomLock) return;          // zoom lock (the zoom menu): the wheel and the keys leave the zoom alone
    if (factor > 1 && this.app.flight?.nearer(sx, sy, this.scale * factor)) return;
    const ns = clamp(this.scale * factor, MIN_SCALE, MAX_SCALE);
    const [wx, wy] = this.toWorld(sx, sy);
    this.scale = ns;
    this.ox = sx - wx * ns; this.oy = sy - wy * ns;
    this.viewAnim = null;
    this.dirty = true;
    this.app.viewChanged?.();
  }

  /** Zoom to a percentage around the middle of the free area (animated). */
  zoomTo(pct, animate = true) {
    const ins = this.app.insets();
    const cx = ins.left + (this.W - ins.left - ins.right) / 2, cy = ins.top + (this.H - ins.top - ins.bottom) / 2;
    const s = clamp((pct / 100) * BASE_SCALE, MIN_SCALE, MAX_SCALE);
    const [wx, wy] = this.toWorld(cx, cy);
    this.animateTo(s, cx - wx * s, cy - wy * s, animate);
  }

  animateTo(s, ox, oy, animate = true) {
    if (!animate || reducedMotion.value) { this.scale = s; this.ox = ox; this.oy = oy; this.dirty = true; this.app.viewChanged?.(); return; }
    const mk = (v, t) => { const sp = new Spring(v, { response: 0.45, damping: 1 }); sp.to(t); return sp; };
    this.viewAnim = { s: mk(this.scale, s), x: mk(this.ox, ox), y: mk(this.oy, oy) };
  }

  /* The sideways lock (the button beside undo, on a sheet): the page stays centred left to right;
     moving the board only scrolls it up and down (as in Whiteboard). */
  holdSheetCentre() {
    if (!this.app.hLocked?.()) return;
    const page = pageOf(this.app.scene.board), ins = this.app.insets();
    const ox = ins.left + (this.W - ins.left - ins.right) / 2 - (page.x + page.w / 2) * this.scale;
    if (Math.abs(ox - this.ox) > 0.01) { this.ox = ox; this.dirty = true; }
    if (this.inertia) this.inertia.vx = 0;
  }

  /** Bounds of everything on the board, in grid steps, or null. */
  contentBounds(now = false) {
    const c = this.app.scene;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    const grow = (b) => { x1 = Math.min(x1, b[0]); y1 = Math.min(y1, b[1]); x2 = Math.max(x2, b[2]); y2 = Math.max(y2, b[3]); };
    const lab = this.app.lab && this.app.world, more = lab?.bounds(); if (more) grow(more);
    for (const o of c.components) grow(now || lab ? this.boxNow(o) : worldBox(o));
    for (const p of c.pictures || []) grow([p.x, p.y, p.x + p.w, p.y + p.h]);
    if (this.app.results && !now) { y1 -= 2.5; y2 += 4.5; }             // (room for the diagrams and the supports' arrows)
    return Number.isFinite(x1) ? [x1, y1, x2, y2] : null;
  }
  /** The box round a part where it is now. */
  boxNow(c) {
    const el = this.app.elOf?.(c);
    if (!el || this.app.atStart) return worldBox(c);
    if (!el.body) return boxOf(c, nowPoints(el));
    const b = worldBox(c), p = poseOf(el), k = Math.cos(p.a), s = Math.sin(p.a);
    return boxAround([[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => [p.x + k * (x - p.x0) - s * (y - p.y0), p.y + s * (x - p.x0) + k * (y - p.y0)]));
  }

  /** Animate the view to fit the scene, or the page on a sheet (critically damped spring). */
  fit(animate = true, what = 'auto') {
    const page = pageOf(this.app.scene.board);
    let b = what !== 'content' && page ? [page.x, page.y, page.x + page.w, page.y + page.h] : this.contentBounds();
    if (!b) b = page ? [page.x, page.y, page.x + page.w, page.y + page.h] : null;
    const ins = this.app.insets();
    if (!b) {                                         // nothing on an endless board: 100 %, around the origin
      const cx = ins.left + (this.W - ins.left - ins.right) / 2, cy = ins.top + (this.H - ins.top - ins.bottom) / 2;
      this.animateTo(BASE_SCALE, cx, cy, animate);
      return;
    }
    const [x1, y1, x2, y2] = b;
    const pad = page && what !== 'content' ? 24 : 56;
    const aw = Math.max(80, this.W - ins.left - ins.right - pad * 2), ah = Math.max(80, this.H - ins.top - ins.bottom - pad * 2);
    const s = clamp(Math.min(aw / Math.max(x2 - x1, 4), ah / Math.max(y2 - y1, 4)), MIN_SCALE, 44);
    const cx = ins.left + pad + aw / 2, cy = ins.top + pad + ah / 2;
    this.animateTo(s, cx - ((x1 + x2) / 2) * s, cy - ((y1 + y2) / 2) * s, animate);
  }

  /** The parts, what lies lowest first: grounds and guides, then bodies, springs, and joints on top. */
  ordered(list = this.app.scene.components) { return list.filter((c) => TYPES[c.type]).map((c, i) => [zOf(c), i, c]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((q) => q[2]); }
  onPart(c, wx, wy, tol) {
    const el = this.app.elOf(c), d = TYPES[c.type];
    if (d.fill && !this.app.atStart) return false;            // (it has run off)
    if (!el || this.app.atStart) return d.hit(c, pointsOf(c), wx, wy, tol);
    if (el.body) { const [x, y] = toBuilt(el, wx, wy); return d.hit(c, pointsOf(c), x, y, tol); }
    return d.hit(c, nowPoints(el), wx, wy, tol);
  }
  hitComp(wx, wy, touch) {
    const tol = (touch ? 13 : 5) / this.scale, list = this.ordered().reverse();
    // Exactly on something first; then near something (a thin bar beside a block).
    return list.find((c) => !Live.heldByOther(c.id) && this.onPart(c, wx, wy, 0.02)) || list.find((c) => !Live.heldByOther(c.id) && this.onPart(c, wx, wy, tol)) || null;
  }
  /** An end (or a joint, where several meet) under the pointer: { x, y, at: [{ c, k }] }. Only while building. */
  hitJoint(wx, wy, touch) {
    if (!this.app.atStart) return null;
    const r = Math.max((touch ? 17 : 8) / this.scale, 0.12);
    let best = null, d = r;
    for (const m of this.app.net?.meets || []) {
      if (!m.at.some((q) => TYPES[q.c.type].pts) || m.at.some((q) => Live.heldByOther(q.c.id))) continue;
      const q = Math.hypot(m.x - wx, m.y - wy);
      if (q < d) { d = q; best = m; }
    }
    return best;
  }
  /** The handles of the one part that is selected: its size, its turn. (Its ends are its joints.) */
  gripsOf(c) {
    const d = TYPES[c.type], out = [];
    if (d.sized && !d.rad?.(c.props)) blockCorners(c).forEach(([x, y], i) => out.push({ x, y, kind: 'corner', i }));
    if (d.type === 'wheel' || d.rad?.(c.props)) { const [x, y] = spot(c, c.props.r / perStep(c), 0); out.push({ x, y, kind: 'radius' }); }
    if (d.grips) out.push(...d.grips(c, this.app));
    if (this.ownKnob(c)) { const r = d.size ? d.size(c.props)[2] / MM : d.rad?.(c.props) ? c.props.r / perStep(c) : d.sized ? c.props.h / perStep(c) / 2 : d.gear ? gearR(c) : d.type === 'wheel' ? c.props.r / M : 1; const [x, y] = spot(c, 0, -r - 26 / this.scale); const [bx, by] = spot(c, 0, -r); out.push({ x, y, bx, by, kind: 'turn' }); }
    if (d.drawn) {
      const P = pointsOf(c);
      if (P.length <= 40) P.forEach(([px, py], k) => out.push({ x: px, y: py, kind: 'point', k }));
    } else if (d.pts) pointsOf(c).forEach(([x, y], k) => out.push({ x, y, kind: d.optics || d.kind ? 'point' : 'end', k }));
    return out;
  }
  /** Does this part turn about its own middle, with a knob that turns with it? */
  ownKnob(c) { const d = TYPES[c.type]; return !!d.turns && !d.annotation; }
  /* Turning, as in Whiteboard: a frame round what is selected, and a knob above it that turns all of it together, about the
     middle. With Shift, or another finger on the screen, in steps of 45°. A single block, wheel or gear has the knob on itself. */
  turnFrame() {
    if (this.placing || !this.sel.size) return null;
    const d = this.drag;
    if (d?.kind === 'turn' && d.frame) return d.frame;
    const { comps, pics } = this.app.selectedItems(), notes = comps.every((c) => TYPES[c.type].annotation);
    if (!comps.length || (!this.app.atStart && !(notes && !pics.length))) return null;
    if (comps.length + pics.length === 1) { const t = TYPES[comps[0].type]; if (this.ownKnob(comps[0]) || (!t.pts && !t.annotation)) return null; }
    const b = this.boxOfSel(comps, pics), pad = 0.3;
    return { x: b[0] - pad, y: b[1] - pad, w: b[2] - b[0] + 2 * pad, h: b[3] - b[1] + 2 * pad, a: 0 };
  }
  knobOf(f) { const c = [f.x + f.w / 2, f.y + f.h / 2], at = (y) => { const [u, v] = turnBy(0, y, f.a); return [c[0] + u, c[1] + v]; }; return { c, top: at(-f.h / 2), knob: at(-f.h / 2 - 30 / this.scale) }; }
  hitTurn(sx, sy, touch) {
    const f = this.turnFrame();
    if (!f) return null;
    const [x, y] = this.toScreen(...this.knobOf(f).knob);
    return Math.hypot(sx - x, sy - y) <= (touch ? 24 : 12) ? f : null;
  }
  beginTurn(d) {
    const one = d.comp;
    d.dx = d.dy = 0;
    this.beginMove(d, false);
    if (!this.drag) return;
    d.kind = 'turn'; d.mid = one ? [one.x, one.y] : this.knobOf(d.frame).c;
    d.a0 = (Math.atan2(d.wy - d.mid[1], d.wx - d.mid[0]) * 180) / Math.PI; d.now = 0;
    d.rots = this.app.selectedItems().comps.filter((c) => TYPES[c.type].turns).map((c) => [c, c.rot || 0]);
    for (const c of this.app.selectedItems().comps) if (c.type === 'ground') { settleGround(c); const o = d.pts.find((q) => q.o.c === c)?.o; if (o) o.P = pointsOf(c); }
  }
  /** Turned to where the pointer is. */
  applyTurn(d, wx, wy) {
    if (wx !== undefined) d.to = [wx, wy];
    const r0 = d.comp ? d.rots[0][1] : 0;
    let a = (Math.atan2(d.to[1] - d.mid[1], d.to[0] - d.mid[0]) * 180) / Math.PI - d.a0;
    a = d.shift || d.more ? Math.round((r0 + a) / 45) * 45 - r0 : Math.round(r0 + a) - r0;
    a = norm180(a);
    if (a === d.now) return;
    d.now = a;
    const turn = ([x, y]) => { const [u, v] = turnBy(x - d.mid[0], y - d.mid[1], a); return [d.mid[0] + u, d.mid[1] + v]; }, by = new Map();
    for (const { o, k } of d.pts) { if (!by.has(o)) by.set(o, o.P.map((p) => p.slice())); by.get(o)[k] = turn(o.P[k]); }
    for (const [o, P] of by) setPoints(o.c, P);
    for (const [c, r] of d.rots) c.rot = norm180(r + a);
    for (const { p, x, y } of d.pics) { const [u, v] = turn([x + p.w / 2, y + p.h / 2]); p.x = u - p.w / 2; p.y = v - p.h / 2; }
    if (d.frame) d.frame.a = a;
    this.app.live(); this.app.refreshInspector(true);
  }
  theOne() { return this.sel.size === 1 && (this.app.atStart || TYPES[this.app.scene.components.find((c) => this.sel.has(c.id))?.type]?.annotation) ? this.app.scene.components.find((c) => this.sel.has(c.id)) || null : null; }
  hitGrip(sx, sy, touch) {
    const c = this.theOne();
    if (!c) return null;
    for (const g of this.gripsOf(c)) { const [x, y] = this.toScreen(g.x, g.y); if (Math.hypot(sx - x, sy - y) <= (touch ? 20 : 10)) return { ...g, c }; }
    return null;
  }

  hitPicture(wx, wy, withLocked = false) {
    const ps = this.app.scene.pictures || [];
    for (let i = ps.length - 1; i >= 0; i--) {
      const p = ps[i];
      if ((withLocked || !p.locked) && !Live.heldByOther(p.id) && wx >= p.x && wx <= p.x + p.w && wy >= p.y && wy <= p.y + p.h) return p;
    }
    return null;
  }

  /** The resize handle of a single selected picture, at screen point. */
  hitHandle(sx, sy, touch) {
    if (this.sel.size !== 1) return null;
    const id = [...this.sel][0];
    const p = (this.app.scene.pictures || []).find((q) => q.id === id);
    if (!p) return null;
    const [hx, hy] = this.toScreen(p.x + p.w, p.y + p.h);
    return Math.hypot(hx - sx, hy - sy) < (touch ? 22 : 11) ? p : null;
  }

  hitAt(wx, wy, touch, withLocked) {
    const c = this.hitComp(wx, wy, touch);
    if (c) return { kind: 'comp', comp: c };
    const p = this.hitPicture(wx, wy, withLocked);
    return p ? { kind: 'pic', pic: p } : null;
  }

  /* ---------------- events ---------------- */

  bind() {
    const cv = this.cv;
    cv.addEventListener('pointerdown', (e) => this.onDown(e));
    cv.addEventListener('pointermove', (e) => this.onMove(e));
    cv.addEventListener('pointerup', (e) => this.onUp(e, false));
    cv.addEventListener('pointercancel', (e) => this.onUp(e, true));
    cv.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return;
      this.mouse.inside = false; this.hover = null; this.dirty = true;
      this.laserOff();
    });
    cv.addEventListener('pointerenter', (e) => { if (e.pointerType !== 'touch') this.mouse.inside = true; });
    cv.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  }

  local(e) { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }

  onDown(e) {
    const [sx, sy] = this.local(e);
    const now = performance.now();
    this.app.closeMenus();
    if (this.app.flight?.on) { this.near = { ...this.near, [e.pointerId]: [sx, sy] }; return; }              // (beside a rocket there is nothing to take hold of: two fingers zoom)
    this.inertia = null; this.viewAnim = null;
    if (document.activeElement && document.activeElement !== document.body && document.activeElement.blur) document.activeElement.blur();
    try { this.cv.setPointerCapture(e.pointerId); } catch { /* ignore */ }

    if (e.pointerType === 'touch') {
      if (this.penDown || now - this.lastPen < 400) return;   // the hand resting while a stylus writes
      this.touches.set(e.pointerId, { x: sx, y: sy, sx, sy, t: now });
      const n = this.touches.size;
      const down = { x: sx, y: sy, t: now, size: Math.max(e.width || 0, e.height || 0) };
      if (n === 1) {
        this.tap = { t: now, max: 1, moved: false, dirty: now - this.lastPen < 1000, downs: [down], ups: [] };
        this.begin(e, sx, sy, 'touch');
        return;
      }
      if (this.tap) { this.tap.max = Math.max(this.tap.max, n); this.tap.downs.push(down); }
      const d = this.drag;
      // Another finger while the first turns the selection: steps of 45°, until it is lifted.
      if (d && d.kind === 'turn' && d.touch) { d.more = e.pointerId; if (this.tap) this.tap.moved = true; if (d.moved && d.to) this.applyTurn(d); return; }
      // A second finger tapping while the first drags parts: rotate them.
      if (n === 2 && d && d.kind === 'move' && d.moved && d.touch) { d.rotTap = { id: e.pointerId, t: now, x: sx, y: sy }; if (this.tap) this.tap.moved = true; return; }
      if (d && d.kind === 'pinch') return;                      // a third finger: the first two keep the pinch
      // A finger resting still while another taps: that tap toggles what it lands on (like Ctrl and a click).
      const first = [...this.touches].find(([id]) => id !== e.pointerId);
      this.fingerTap = n === 2 && first && now - first[1].t > TAP_TOGETHER && Math.hypot(first[1].x - first[1].sx, first[1].y - first[1].sy) < 12 && this.tool === 'select' && !this.placing
        ? { id: e.pointerId, t: now, sx, sy, anchor: first[0], ax: first[1].x, ay: first[1].y } : null;
      this.abandon();
      this.beginPinch();
      return;
    }

    this.touches.clear(); this.tap = null;
    if (e.pointerType === 'pen') { this.penDown = true; this.lastPen = now; }
    if (this.drag) return;
    if (e.button === 2 && this.placing) { this.cancelPlacing(); return; }      // a right click stops putting parts down
    if (e.button === 1 || e.button === 2 || this.spaceDown || this.tool === 'hand') {
      if (this.spaceDown) this.app.spaceUsed = true;
      this.drag = { kind: 'pan', id: e.pointerId, sx, sy, ox: this.ox, oy: this.oy, hist: [[sx, sy, e.timeStamp]], moved: false, button: e.button };
      this.cv.classList.add('panning');
      return;
    }
    if (e.button !== 0) return;
    this.begin(e, sx, sy, e.pointerType);
  }

  /** What a press starts (one finger, the mouse's left button or a pen). */
  begin(e, sx, sy, ptype) {
    const touch = ptype === 'touch';
    const [wx, wy] = this.toWorld(sx, sy);
    const base = { id: e.pointerId, sx, sy, wx, wy, moved: false, shift: e.shiftKey, touch, ptype, t0: performance.now() };

    if (this.placing) {
      const p = this.placing;
      this.mouse.inside = true;
      if (p.from) { this.ghostTo(wx, wy, e.shiftKey); this.app.placeFromGhost(p.sticky); return; }       // (its second end)
      if (pours(p, this.app)) { this.drag = { ...base, kind: 'pour', at: [wx, wy], stroke: (this.strokes = (this.strokes || 0) + 1) }; this.app.told('pour'); return; }
      if (drawnOne(p)) { this.ghostTo(wx, wy, e.shiftKey); this.drag = { ...base, kind: 'draw' }; return; }
      this.ghostTo(wx, wy, e.shiftKey);
      this.drag = { ...base, kind: 'place' };
      if (touch || ptype === 'pen') {
        // pressing and holding still: stop putting parts down (as a right click does)
        clearTimeout(this.holdT);
        this.holdT = setTimeout(() => {
          const d = this.drag;
          if (!d || d.id !== base.id || d.kind !== 'place' || d.moved) return;
          try { navigator.vibrate?.(12); } catch { /* ignore */ }
          this.drag = null;
          this.cancelPlacing();
        }, LONG_PRESS);
      }
      return;
    }
    if (this.tool === 'laser') { this.drag = { ...base, kind: 'laser' }; this.laserAt(e.clientX, e.clientY); return; }   // the laser only points
    if (this.tool === 'hand' && touch) { this.startPan(base, true); return; }

    const hp = this.hitHandle(sx, sy, touch);
    if (hp) { this.drag = { ...base, kind: 'resize', pic: hp, x0: hp.x, y0: hp.y, w0: hp.w, h0: hp.h }; return; }
    const many = e.shiftKey || e.ctrlKey || e.metaKey;
    const grip = this.hitGrip(sx, sy, touch);
    if (grip?.kind === 'turn') { this.drag = { ...base, kind: 'turn', comp: grip.c }; return; }
    const frame = grip ? null : this.hitTurn(sx, sy, touch);
    if (frame) { this.drag = { ...base, kind: 'turn', frame: { ...frame } }; return; }
    if (grip && grip.kind !== 'end') { this.drag = { ...base, kind: 'grip', grip, comp: grip.c }; return; }
    const comp = this.hitComp(wx, wy, touch);
    // The picture an instrument shows: dragged, it goes somewhere else on the board by itself.
    const card = comp && !many && TYPES[comp.type].card && cardBox(comp);
    if (card && inBox(card, wx, wy) && !inBox((([a, b, x, y]) => [a, b, x - a, y - b])(ownBox(comp)), wx, wy)) {
      if (!this.sel.has(comp.id)) { this.sel = this.app.withGroups(new Set([comp.id])); this.app.selectionChanged(); }
      this.drag = { ...base, kind: 'grip', comp, grip: { kind: 'card', dx: wx - card[0] - card[2] / 2, dy: wy - card[1] - card[3] / 2 } };
      if (touch) this.armHold(base, { kind: 'comp', comp });
      return;
    }
    // An end, or a joint: dragged, it takes along everything that meets there.
    const joint = !many && this.hitJoint(wx, wy, touch);
    if (joint && !(comp && TYPES[comp.type].small && !joint.at.some((q) => q.c === comp))) {
      const c = comp && joint.at.some((q) => q.c === comp) ? comp : joint.at.slice().sort((a, b) => zOf(b.c) - zOf(a.c))[0].c;
      const own = joint.at.find((q) => this.sel.has(q.c.id) && TYPES[q.c.type].pts);
      if (!this.sel.has(c.id)) { this.sel = this.app.withGroups(new Set([own ? own.c.id : c.id])); this.app.selectionChanged(); }
      this.drag = { ...base, kind: 'joint', joint, own, target: c, wasSel: true };
      if (touch) this.armHold(base, { kind: 'comp', comp: c });
      return;
    }
    if (comp) {
      const wasSel = this.sel.has(comp.id), ids = this.app.withGroups(new Set([comp.id]));
      if (many) { this.toggleAt(sx, sy); return; }      // with Ctrl (or Shift): only in or out of the selection
      if (!wasSel) this.sel = new Set(ids);
      this.app.selectionChanged();
      // While it moves, dragging pulls on the part; while building, it moves it.
      this.drag = { ...base, kind: this.app.atStart || TYPES[comp.type].annotation ? 'move' : 'pull', target: comp, wasSel };
      if (touch) this.armHold(base, { kind: 'comp', comp });
      return;
    }
    const pic = this.hitPicture(wx, wy);
    if (pic) {
      const wasSel = this.sel.has(pic.id), ids = this.app.withGroups(new Set([pic.id]));
      if (many) { this.toggleAt(sx, sy); return; }
      if (!wasSel) this.sel = new Set(ids);
      this.app.selectionChanged();
      this.drag = { ...base, kind: 'move', target: pic, wasSel };
      if (touch) this.armHold(base, { kind: 'pic', pic });
      return;
    }
    if (!many && this.sel.size) { this.sel.clear(); this.app.selectionChanged(); }
    this.drag = { ...base, kind: 'box', x1: wx, y1: wy, x2: wx, y2: wy, base: new Set(this.sel) };
    if (touch || ptype === 'pen') this.armHold(base, null);        // a finger drags a selection box, as the mouse does; held still, the board's menu
  }

  startPan(base, tapClear) {
    this.drag = { ...base, kind: 'pan', ox: this.ox, oy: this.oy, hist: [[base.sx, base.sy, performance.now()]], tapClear };
    this.cv.classList.add('panning');
  }

  /* Press and hold (touch): on something, its menu; on empty board, the board's. */
  armHold(base, hit) {
    clearTimeout(this.holdT);
    this.holdT = setTimeout(() => {
      const d = this.drag;
      if (!d || d.id !== base.id || d.moved || this.touches.size !== 1) return;
      try { navigator.vibrate?.(12); } catch { /* ignore */ }
      this.drag = null; this.dirty = true;
      const r = this.cv.getBoundingClientRect();
      this.app.contextMenu(base.sx + r.left, base.sy + r.top, hit, hit ? undefined : [base.wx, base.wy]);
    }, LONG_PRESS);
  }

  abandon() {
    clearTimeout(this.holdT);
    const d = this.drag;
    if (!d) return;
    if (d.kind === 'pull') this.app.letGo();
    if (d.moved && ['move', 'joint', 'grip', 'resize', 'turn'].includes(d.kind)) this.app.commit();
    if (d.kind === 'place' && this.placing?.from) this.placing.from = null;
    if (d.holding) Live.release();
    this.drag = null;
    this.cv.classList.remove('panning');
    this.dirty = true;
  }

  beginPinch() {
    const [ia, ib] = [...this.touches.keys()], a = this.touches.get(ia), b = this.touches.get(ib);
    this.cv.classList.remove('panning');
    this.drag = { kind: 'pinch', a: ia, b: ib, d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, t: performance.now() };
  }

  movePinch() {
    const p = this.drag, a = this.touches.get(p.a), b = this.touches.get(p.b);
    if (!a || !b) { if (this.touches.size >= 2) this.beginPinch(); return; }
    const now = performance.now(), d = Math.hypot(a.x - b.x, a.y - b.y) || 1, cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    const jump = Math.hypot(cx - p.cx, cy - p.cy) > JUMP && Math.hypot(cx - p.cx, cy - p.cy) / Math.max(now - p.t, 8) > JUMP_SPEED;
    if (jump || (d > PINCH_MIN && p.d > PINCH_MIN && Math.abs(Math.log(d / p.d)) > 0.7)) { Object.assign(p, { d, cx, cy, t: now }); return; }
    const ratio = d > PINCH_MIN && p.d > PINCH_MIN && !this.app.settings.zoomLock ? clamp(d / p.d, 0.82, 1.22) : 1;
    if (ratio > 1 && this.app.flight?.nearer(cx, cy, this.scale * ratio)) return;
    const s = clamp(this.scale * ratio, MIN_SCALE, MAX_SCALE), k = s / this.scale;
    this.ox = cx - (p.cx - this.ox) * k; this.oy = cy - (p.cy - this.oy) * k; this.scale = s;
    Object.assign(p, { d, cx, cy, t: now });
    this.dirty = true;
    this.app.viewChanged?.();
  }

  /* A two- or three-finger tap: two or three distinct, steady fingers, set down and lifted together. */
  tapCount(t, now) {
    const n = t.downs.length;
    if (t.moved || t.dirty || now - t.t >= 340 || (n !== 2 && n !== 3) || t.max !== n || t.ups.length !== n) return 0;
    if (t.downs[n - 1].t - t.downs[0].t > TAP_TOGETHER || t.ups[n - 1] - t.ups[0] > TAP_TOGETHER) return 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const d = Math.hypot(t.downs[i].x - t.downs[j].x, t.downs[i].y - t.downs[j].y);
      if (d < TAP_APART || d > TAP_SPAN) return 0;
    }
    const sizes = t.downs.map((d) => d.size).filter((s) => s > 1);
    if (sizes.length === n && Math.max(...sizes) > 2.2 * Math.min(...sizes)) return 0;
    return n;
  }

  onMove(e) {
    const [sx, sy] = this.local(e);
    if (this.app.flight?.on) { const T = this.near || {}, k = Object.keys(T); if (T[e.pointerId]) { const o = k.find((q) => q !== String(e.pointerId)); if (o) { const d = Math.hypot(T[o][0] - T[e.pointerId][0], T[o][1] - T[e.pointerId][1]), n = Math.hypot(T[o][0] - sx, T[o][1] - sy); if (d > 10) this.app.flight.zoom(n / d); } T[e.pointerId] = [sx, sy]; } return; }
    if (e.pointerType === 'touch') {
      const t = this.touches.get(e.pointerId);
      if (!t) return;
      t.x = sx; t.y = sy;
      if (this.tap && Math.hypot(t.x - t.sx, t.y - t.sy) > 8) this.tap.moved = true;
      if (this.drag?.kind === 'pinch') { this.movePinch(); return; }
    } else {
      if (e.pointerType === 'pen') this.lastPen = performance.now();
      this.mouse.sx = sx; this.mouse.sy = sy; this.mouse.inside = true;
    }
    const [wx, wy] = this.toWorld(sx, sy);
    const d = this.drag;
    this.dirty = true;

    if (!d) {
      if (e.pointerType === 'touch') return;
      if (this.tool === 'laser') { this.laserAt(e.clientX, e.clientY); return; }
      if (this.placing) this.ghostTo(wx, wy, e.shiftKey);
      this.updateHover(wx, wy, e.pointerType === 'pen');
      return;
    }
    if (d.id !== undefined && d.id !== e.pointerId) return;
    const thresh = d.touch ? 9 : 3;
    if (!d.moved && d.sx !== undefined && Math.hypot(sx - d.sx, sy - d.sy) > thresh) {
      d.moved = true;
      clearTimeout(this.holdT);
      if (d.kind === 'move') { this.beginMove(d, e.altKey); if (this.app.optics && this.drag) d.beams = this.beamsNow(new Set(d.pts.map((q) => q.o.c))); }
      else if (d.kind === 'turn') { d.sel = null; this.beginTurn(d); }
      else if (d.kind === 'joint') this.beginJoint(d, e.altKey);
      else if (d.kind === 'pull') { if (!this.app.grab(d.target, d.wx, d.wy)) { this.drag = null; return; } }
      else if (!this.holdFor(d)) return;
      if (!this.drag) return;                    // (someone else is working on it)
    }

    switch (d.kind) {
      case 'pan': {
        const l = d.hist[d.hist.length - 1];
        if (d.touch && Math.hypot(sx - l[0], sy - l[1]) > JUMP && Math.hypot(sx - l[0], sy - l[1]) / Math.max(e.timeStamp - l[2], 8) > JUMP_SPEED) {
          d.ox += l[0] - sx; d.oy += l[1] - sy;          // a glitch: re-anchor, don't jump
        }
        this.ox = d.ox + sx - d.sx; this.oy = d.oy + sy - d.sy;
        d.hist.push([sx, sy, e.timeStamp]);
        if (d.hist.length > 8) d.hist.shift();
        this.app.viewChanged?.();
        break;
      }
      case 'place': {
        // Pressed and dragged: a part of two ends is drawn from where it was pressed to here.
        const p = this.placing;
        if (d.moved && p && twoEnded(p) && !p.from) p.from = [p.x, p.y];
        this.ghostTo(wx, wy, e.shiftKey);
        break;
      }
      case 'laser':
        this.laserAt(e.clientX, e.clientY);
        break;
      case 'draw': {                                // an outline, by hand (pressed and pulled along)
        const p = this.placing;
        if (!d.moved || !p) break;
        p.free ||= [this.toWorld(d.sx, d.sy)];
        const l = p.free[p.free.length - 1];
        if (Math.hypot(wx - l[0], wy - l[1]) > Math.max(0.06, 2.5 / this.scale)) p.free.push(clampPoint(this.app.scene.board, wx, wy));
        break;
      }
      case 'pull':
        if (d.moved) this.app.pull(wx, wy);
        break;
      case 'turn':
        if (d.moved && d.pts) { d.shift = e.shiftKey; this.applyTurn(d, wx, wy); }
        break;
      case 'pour':
        d.at = [wx, wy];
        break;
      case 'move': {
        if (!d.moved) break;
        const rx = d.axis === 'h' ? 0 : wx - d.wx, ry = d.axis === 'v' ? 0 : wy - d.wy;
        let [dx, dy] = this.snapMove(d, rx, ry, e.shiftKey);
        [dx, dy] = clampMove(this.app.scene.board, d.box, dx, dy);
        if (dx !== d.dx || dy !== d.dy) { d.dx = dx; d.dy = dy; this.applyMove(d, dx, dy); this.app.live(); }
        Live.moveHeld(dx, dy);
        break;
      }
      case 'joint': {
        if (!d.moved) break;
        let [x, y] = this.snapPoint(wx, wy, new Set(d.pts.map((q) => q.o.c)), e.shiftKey);
        [x, y] = clampPoint(this.app.scene.board, x, y);
        if (x !== d.x || y !== d.y) { d.x = x; d.y = y; this.applyMove(d, x - d.joint.x, y - d.joint.y); this.app.live(); }
        break;
      }
      case 'grip': {
        if (d.moved) { this.moveGrip(d, wx, wy, e.shiftKey); this.app.live(); this.app.refreshInspector(true); }
        break;
      }
      case 'resize': {
        const p = d.pic;
        let w = Math.max(1, wx - d.x0), h = Math.max(1, wy - d.y0);
        if (!e.shiftKey) { const k = Math.max(w / d.w0, h / d.h0); w = d.w0 * k; h = d.h0 * k; }
        p.w = Math.round(w * 4) / 4; p.h = Math.round(h * 4) / 4;
        this.app.live();
        break;
      }
      case 'box': {
        d.x2 = wx; d.y2 = wy;
        this.boxSelect(d);
        break;
      }
    }
  }

  onUp(e, cancelled) {
    if (this.near) { delete this.near[e.pointerId]; if (this.app.flight?.on) return; }
    const now = performance.now();
    if (e.pointerType === 'pen') { this.penDown = false; this.lastPen = now; }
    if (e.pointerType === 'touch') {
      const tt = this.touches.get(e.pointerId);
      if (!this.touches.delete(e.pointerId)) return;
      if (this.tap) this.tap.ups.push(now);
      const ft = this.fingerTap;
      if (ft && ft.id === e.pointerId) {
        this.fingerTap = null;
        const a = this.touches.get(ft.anchor);
        if (!cancelled && a && now - ft.t < 450 && Math.hypot(tt.x - ft.sx, tt.y - ft.sy) < 12 && Math.hypot(a.x - ft.ax, a.y - ft.ay) < 12) {
          if (this.tap) this.tap.dirty = true;                    // (not a two-finger tap: no undo)
          this.toggleAt(ft.sx, ft.sy, true);
          this.drag = { kind: 'anchor', id: ft.anchor, touch: true };   // the resting finger: more taps toggle more
          return;
        }
      }
      const d = this.drag;
      if (d?.kind === 'turn' && d.more === e.pointerId) { d.more = 0; if (d.moved && d.to) this.applyTurn(d); return; }
      if (d?.rotTap && d.rotTap.id === e.pointerId) {
        if (!cancelled && now - d.rotTap.t < 400) this.rotateDuring(d);
        d.rotTap = null;
      } else if (d?.kind === 'pinch') {
        if (this.touches.size >= 2) this.beginPinch();
        else if (this.touches.size === 1) {
          const [id, t] = [...this.touches][0];
          this.drag = { kind: 'pan', id, sx: t.x, sy: t.y, ox: this.ox, oy: this.oy, hist: [[t.x, t.y, e.timeStamp]], moved: true, touch: true };
        } else this.drag = null;
      } else if (d && d.id === e.pointerId) this.endDrag(e, cancelled);
      if (this.touches.size === 0 && this.tap) {
        const n = cancelled ? 0 : this.tapCount(this.tap, now);
        this.tap = null;
        if (n === 2) this.app.undo(); else if (n === 3) this.app.redo();
      }
      return;
    }
    const d = this.drag;
    if (d && (d.id === undefined || d.id === e.pointerId)) this.endDrag(e, cancelled);
  }

  endDrag(e, cancelled) {
    const d = this.drag;
    try { this.endDragHere(e, cancelled); } finally { if (d && d.holding) Live.release(); }
  }

  endDragHere(e, cancelled) {
    clearTimeout(this.holdT);
    const d = this.drag;
    this.drag = null;
    this.dirty = true;
    this.cv.classList.remove('panning');
    const [ux, uy] = this.local(e);
    const tapped = !cancelled && !d.moved && Math.hypot(ux - d.sx, uy - d.sy) < (d.touch ? 10 : 4);

    switch (d.kind) {
      case 'anchor':
        return;
      case 'laser':
        if (d.touch) this.laserOff();
        return;
      case 'pan': {
        if (tapped) {
          const [wx, wy] = this.toWorld(d.sx, d.sy);
          if (d.button === 2) { this.app.contextMenu(e.clientX, e.clientY, this.hitAt(wx, wy, false, true)); return; }
          if (d.tapClear) {
            if (this.doubleTap(d, wx, wy, null)) return;
            if (this.sel.size) { this.sel.clear(); this.app.selectionChanged(); }
          }
          return;
        }
        // momentum: project velocity forward (Apple scroll deceleration)
        const h = d.hist;
        if (h.length >= 2 && !reducedMotion.value) {
          const a = h[0], b = h[h.length - 1];
          const dt = (b[2] - a[2]) / 1000;
          if (dt > 0 && e.timeStamp - b[2] < 80) {
            let vx = ((b[0] - a[0]) / dt) * 0.6, vy = ((b[1] - a[1]) / dt) * 0.6;   // a short, light glide
            const v = Math.hypot(vx, vy);
            if (v > 1600) { vx *= 1600 / v; vy *= 1600 / v; }
            if (v > 220) this.inertia = { vx, vy };
          }
        }
        return;
      }
      case 'place': {
        const p = this.placing;
        if (cancelled || !p) return;
        const [wx, wy] = this.toWorld(ux, uy);
        // A click with a part of two ends puts its first end down; the next click, its second. (A tap: the whole part.)
        if (!d.moved && twoEnded(p) && !d.touch) { p.from = [p.x, p.y]; return; }
        this.ghostTo(wx, wy, e.shiftKey);
        this.app.placeFromGhost(p.sticky);
        return;
      }
      case 'draw': {
        const p = this.placing;
        if (!p || cancelled) { if (p) p.free = null; return; }
        if (d.moved && p.free) { const P = p.free; p.free = null; this.finishOutline(this.tidy(P)); return; }
        // Clicked: a corner. On the first one again (or twice at one spot): that was all of them.
        const [wx, wy] = this.toWorld(ux, uy), C = p.path ||= [], q = clampPoint(this.app.scene.board, ...this.snapPoint(wx, wy, null, e.shiftKey)), near = Math.max(0.35, 11 / this.scale), again = this.secondTap(d);
        if (C.length > 2 && (again || Math.hypot(q[0] - C[0][0], q[1] - C[0][1]) < near)) { this.finishOutline(C); return; }
        if (!C.length || Math.hypot(q[0] - C[C.length - 1][0], q[1] - C[C.length - 1][1]) > 0.05) C.push(q);
        return;
      }
      case 'pull':
        this.app.letGo();
        if (tapped) { const [wx, wy] = this.toWorld(d.sx, d.sy); if (d.target.type === 'tap') this.app.turnTap(d.target); else this.doubleTap(d, wx, wy, d.target); }
        return;
      case 'resize': case 'grip':
        if (d.moved) { this.app.commit(); this.app.refreshInspector(true); } else if (tapped && d.comp) this.doubleTap(d, d.wx, d.wy, d.comp);
        return;
      case 'pour': return;
      case 'turn':
        if (d.moved) { this.app.commit(); this.app.refreshInspector(true); }
        return;
      case 'move': case 'joint':
        if (d.moved) { this.app.commit(); this.app.refreshInspector(true); return; }
        if (d.wasSel && !d.shift && this.app.selectedUnits() > 1) { this.sel = this.app.withGroups(new Set([d.target.id])); this.app.selectionChanged(); }
        if (tapped) {
          const [wx, wy] = this.toWorld(d.sx, d.sy), c = d.kind === 'joint' ? this.hitComp(wx, wy, d.touch) || d.target : d.target;
          if (d.kind === 'joint' && !this.sel.has(c.id)) { this.sel = this.app.withGroups(new Set([c.id])); this.app.selectionChanged(); }
          if (TYPES[c.type].handle?.(c, wx, wy, (d.touch ? 12 : 3) / this.scale)) { if (TYPES[c.type].opens) this.app[TYPES[c.type].opens](); else this.app.turnTap(c); return; }
          this.doubleTap(d, wx, wy, c);
        }
        return;
      case 'box':
        if (!d.moved && !cancelled) {
          const [wx, wy] = this.toWorld(d.sx, d.sy);
          if (this.doubleTap(d, wx, wy, null)) return;
        }
        this.app.selectionChanged();
        return;
    }
  }

  /** Is this tap the second of two quick ones at one spot? */
  secondTap(d) {
    const now = performance.now(), p = this.lastTap;
    this.lastTap = { t: now, sx: d.sx, sy: d.sy, type: d.ptype };
    if (!p || now - p.t > 380 || p.type !== d.ptype || Math.hypot(d.sx - p.sx, d.sy - p.sy) > (d.touch ? 26 : 8)) return false;
    this.lastTap = null;
    return true;
  }

  /** The second of two quick taps at one spot: edit what is there, or paste on empty board. */
  doubleTap(d, wx, wy, target) {
    if (!this.secondTap(d)) return false;
    if (target && target.type) { if (TYPES[target.type].opens) this.app[TYPES[target.type].opens](); else this.app.editComponent(target); return true; }
    if (!target && this.app.canPaste()) { this.app.paste({ at: [wx, wy] }); return true; }
    return false;
  }

  /* Rotate what the first finger is dragging (a tap with a second finger). */
  rotateDuring(d) {
    if (!d.pts) return;
    d.axis = null;
    this.app.rotateSelection(1, true);
    this.beginMove(d, d.alone);
    try { navigator.vibrate?.(8); } catch { /* ignore */ }
  }

  onWheel(e) {
    e.preventDefault();
    if (this.app.flight?.on) { this.app.flight.zoom(Math.exp(-(e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * (e.ctrlKey && Math.abs(e.deltaY) < 50 ? 0.01 : 0.0015))); return; }
    this.inertia = null; this.viewAnim = null;
    this.app.closeMenus();
    const [sx, sy] = this.local(e);
    let dx = e.deltaX, dy = e.deltaY;
    if (e.deltaMode === 1) { dx *= 16; dy *= 16; }
    const mouseWheel = e.deltaMode !== 0 || (dx === 0 && Number.isInteger(dy) && Math.abs(dy) >= 50) || (e.shiftKey && dy === 0 && Math.abs(dx) >= 40);
    if (mouseWheel && e.shiftKey) { this.oy -= dy || dx; this.dirty = true; this.app.viewChanged?.(); return; }
    if (mouseWheel && this.app.settings.zoomLock && !e.ctrlKey && !e.metaKey) { this.oy -= dy; this.dirty = true; return; }   // zoom locked: the wheel scrolls
    if (e.ctrlKey || e.metaKey || mouseWheel) {
      this.zoomAt(sx, sy, Math.exp(-dy * (e.ctrlKey && !mouseWheel ? 0.01 : 0.0015)));
    } else {
      if (this.app.hLocked?.() && Math.abs(dx) > Math.abs(dy)) dy = dx;
      this.ox -= dx; this.oy -= dy;
      this.dirty = true;
      this.app.viewChanged?.();
    }
  }

  updateHover(wx, wy, pen) {
    const h = this.hitAt(wx, wy, pen);
    this.hover = h;
    this.hoverJoint = !this.placing && this.tool === 'select' ? this.hitJoint(wx, wy, pen) : null;
    const grip = this.hitGrip(this.mouse.sx, this.mouse.sy, pen), turn = !grip && this.hitTurn(this.mouse.sx, this.mouse.sy, pen);
    let cur = 'default';
    if (this.tool === 'laser') cur = 'none';                 // the laser's dot is the pointer
    else if (this.placing) cur = twoEnded(this.placing) || drawnOne(this.placing) ? 'crosshair' : 'default';
    else if (this.tool === 'hand') cur = 'grab';
    else if (this.hitHandle(this.mouse.sx, this.mouse.sy, pen)) cur = 'nwse-resize';
    else if (grip && grip.kind !== 'end') cur = grip.kind === 'turn' ? 'grab' : grip.kind === 'point' ? 'move' : 'nwse-resize';
    else if (turn) cur = 'grab';
    else if (this.hoverJoint) cur = 'crosshair';
    else if (h?.kind === 'comp') cur = this.app.atStart || !this.app.elOf(h.comp)?.body || this.app.elOf(h.comp).body.fixed ? 'move' : 'grab';
    else if (h?.kind === 'pic') cur = 'move';
    this.cv.style.cursor = cur;
  }

  startPlacing(type) {
    this.app.setTool('select');
    this.placing = { type, x: 0, y: 0, rot: 0, q: newPoints(type), props: defaultProps(type), from: null };
    this.cv.style.cursor = twoEnded(this.placing) || drawnOne(this.placing) ? 'crosshair' : 'default';
    this.dirty = true;
  }

  /** A hand-drawn outline with only the points it needs, its ends joined. */
  tidy(P) {
    const n = P.length;
    if (n > 8 && dist2(P[0], P[n - 1]) < 1e-3) P = P.slice(0, -1);
    // (from the two spots farthest apart, so neither end of the drawn line matters)
    let k = 0, far = 0;
    P.forEach((p, i) => { const q = dist2(p, P[0]); if (q > far) { far = q; k = i; } });
    let tol = DRAW_TOL, out;
    do { out = [...simplify(P.slice(0, k + 1), tol).slice(0, -1), ...simplify([...P.slice(k), P[0]], tol).slice(0, -1)]; tol *= 1.4; } while (out.length > 80);
    return out;
  }
  /** An outline is done: the part it makes. */
  finishOutline(P) {
    const p = this.placing;
    p.path = p.free = null;
    if (P.length < 3 || Math.abs(polyArea(P).a) < 0.15) { this.dirty = true; return; }      // (a line, or a dot: nothing)
    p.x = P[0][0]; p.y = P[0][1]; p.q = P.slice(1).map(([x, y]) => [x - p.x, y - p.y]);
    if (p.type === 'shape') p.props.m = shapeMass(P);
    this.app.placeFromGhost(p.sticky);
  }

  startPlacingSticker(st) {
    this.app.setTool('select');
    const data = st.data, box = this.app.boxOfPieces(data);
    if (!box) return;
    this.placing = { sticker: st, data, cx: Math.round((box[0] + box[2]) / 2), cy: Math.round((box[1] + box[3]) / 2), box, x: 0, y: 0 };
    this.cv.style.cursor = 'default';
    this.dirty = true;
  }

  ghostTo(wx, wy, free) {
    const p = this.placing;
    if (!p) return;
    const board = this.app.scene.board;
    if (p.sticker) {
      let x = Math.round(wx), y = Math.round(wy);
      const b = p.box, [ddx, ddy] = clampMove(board, [b[0] - p.cx + x, b[1] - p.cy + y, b[2] - p.cx + x, b[3] - p.cy + y], 0, 0);
      p.x = x + ddx; p.y = y + ddy;
    } else if (p.from) {
      const [x, y] = clampPoint(board, ...this.snapPoint(wx, wy, null, free));
      p.x = p.from[0]; p.y = p.from[1];
      p.q = [[x - p.x, y - p.y]];
      if (p.type === 'rope') p.q = spread(p);
    } else {
      const d = TYPES[p.type];
      if (d.annotation) { [p.x, p.y] = clampPoint(board, free ? wx : Math.round(wx), free ? wy : Math.round(wy)); this.snapTo = null; this.dirty = true; return; }
      if (d.drawn && p.drop) { const b = boxAround([[0, 0], ...p.q]); p.x = Math.round(wx - (b[0] + b[2]) / 2); p.y = Math.round(wy - (b[1] + b[3]) / 2); this.dirty = true; return; }
      let at = d.gear ? this.snapGear(p, wx, wy, null, free) : null;
      at ||= p.drop && twoEnded(p) ? this.snapPoint(wx - p.q[p.q.length - 1][0] / 2, wy - p.q[p.q.length - 1][1] / 2, null, free) : this.snapPoint(wx, wy, null, free);
      if (d.sized && !free) at = this.snapFlush(p, at);
      p.x = at[0]; p.y = at[1];
      if (confined(board)) { const [dx, dy] = clampMove(board, worldBox(p), 0, 0); p.x += dx; p.y += dy; }
    }
    this.dirty = true;
  }

  /** Dragging from the dock: follow the pointer in screen coordinates. */
  ghostAt(cx, cy) {
    const r = this.cv.getBoundingClientRect();
    const [wx, wy] = this.toWorld(cx - r.left, cy - r.top);
    this.mouse.sx = cx - r.left; this.mouse.sy = cy - r.top;
    this.mouse.inside = this.overBoard(cx, cy);
    this.ghostTo(wx, wy);
  }

  /** Is this point of the screen the board: the canvas, or something that only floats over it (a message)? */
  overBoard(cx, cy) {
    const o = document.elementFromPoint(cx, cy);
    return o === this.cv || !!o?.closest('#toast, #sel-bar, #banner, .laser');
  }

  dropAt(cx, cy) {
    if (this.placing) this.placing.drop = true;
    this.ghostAt(cx, cy);
    if (this.placing) this.app.placeFromGhost(false);
  }

  /** Esc or a right click: an outline under way is dropped first, then the part. */
  cancelPlacing() { if (this.placing?.path?.length) { this.placing.path = null; this.dirty = true; return; } this.placing = null; this.cv.style.cursor = 'default'; this.dirty = true; this.app.placingChanged?.(); }

  /* ---------------- snapping ----------------
     An end goes to another part's end or middle when it is near one, else onto a bar or a rail it is near,
     else to the half grid steps. Shift: anywhere. */
  snapPoint(x, y, skip, free) {
    this.snapTo = null;
    if (free) return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
    if (this.app.optics) return this.snapBench(x, y, skip);
    if (this.app.lab) return this.app.lab.snap(this.app, x, y, skip, 13 / this.scale, (p) => { this.snapTo = p; });
    const r = Math.min(0.9, 13 / this.scale), comps = this.app.scene.components;
    let best = null, d = r;
    for (const c of comps) {
      if (skip?.has(c) || TYPES[c.type]?.annotation || !TYPES[c.type]) continue;
      if (c.type === 'ground' || c.type === 'rail' || TYPES[c.type].fill) continue;
      for (const [px, py] of pointsOf(c)) { const q = Math.hypot(px - x, py - y); if (q < d) { d = q; best = [px, py]; } }
    }
    if (best) { this.snapTo = best; return best.slice(); }
    const gx = Math.round(x * 2) / 2, gy = Math.round(y * 2) / 2;
    let line = null; d = r * 0.8;
    for (const c of comps) {
      if (skip?.has(c) || (c.type !== 'bar' && c.type !== 'rail')) continue;
      const [a, b] = pointsOf(c), q = segDist([x, y], a, b);
      if (q < d) { d = q; line = [a, b]; }
    }
    if (line) {
      const [a, b] = line, L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1, on = (px, py) => clamp(((px - a[0]) * (b[0] - a[0]) + (py - a[1]) * (b[1] - a[1])) / L2, 0, 1);
      const t = on(gx, gy); best = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
      this.snapTo = best;
      return best.slice();
    }
    return [gx, gy];
  }
  /* On an optical bench: whole millimetres; but near a beam, onto it, and near the middle of another part, in line with it (the thin
     lines show with what). Shift: anywhere. */
  snapBench(x, y, skip) {
    const r = 5 / this.scale, mm = (v) => Math.round(v * 10) / 10;
    this.guides = []; this.snapTo = null;
    // (the beams as they were when the move began: what is moved changes its own)
    const beams = this.drag?.beams || this.beamsNow(skip);
    let best = null, d = r;
    for (const s of beams) { const q = segDist([x, y], s[0], s[1]); if (q < d) { d = q; best = s; } }
    if (best) {
      const [[ax, ay], [bx, by]] = best, L = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / L, uy = (by - ay) / L, t = clamp((mm(x) - ax) * ux + (mm(y) - ay) * uy, 0, L);
      this.guides.push([ax, ay, bx, by]);
      return [+(ax + ux * t).toFixed(4), +(ay + uy * t).toFixed(4)];
    }
    let gx = mm(x), gy = mm(y), dx = r, dy = r, atX = null, atY = null;
    for (const c of this.app.scene.components) {
      if (skip?.has(c) || !TYPES[c.type]?.optics || TYPES[c.type].sheet) continue;
      if (Math.abs(c.x - x) < dx) { dx = Math.abs(c.x - x); atX = c; }
      if (Math.abs(c.y - y) < dy) { dy = Math.abs(c.y - y); atY = c; }
    }
    if (atX) gx = atX.x;
    if (atY) gy = atY.y;
    if (atX) this.guides.push([gx, atX.y, gx, gy]);
    if (atY) this.guides.push([atY.x, gy, gx, gy]);
    return [gx, gy];
  }
  /** The middle of every beam on the bench, but those that come from the parts in skip: [[[x, y], [x, y]]…]. */
  beamsNow(skip) {
    const own = [...(skip || [])].map((c) => c.id);
    return (this.app.world?.light?.chiefs || []).filter((q) => q.p > 0.02 && !q.b.tint && !own.some((id) => String(q.b.root).startsWith(id))).slice(0, 400).map((q) => [[q.P[0] / MM, -q.P[1] / MM], [q.Q[0] / MM, -q.Q[1] / MM]]).filter(([a, b]) => dist2(a, b) > 0.05);
  }
  /** A gear beside another of the same module: just as far as meshes. (Or in a ring.) */
  snapGear(c, x, y, skip, free) {
    if (free) return null;
    const R = gearR(c), inner = TYPES[c.type].inner;
    for (const o of this.app.scene.components) {
      if (!TYPES[o.type]?.gear || o.id === c.id || skip?.has(o) || Math.abs(o.props.mod - c.props.mod) > 1e-9) continue;
      const D = Math.hypot(x - o.x, y - o.y), oi = TYPES[o.type].inner;
      if (inner && oi) continue;
      const want = inner || oi ? Math.abs(gearR(o) - R) : gearR(o) + R;
      if (D < 1e-6 || Math.abs(D - want) > Math.max(0.35, 14 / this.scale)) continue;
      // (straight beside or above it when nearly so)
      let a = Math.atan2(y - o.y, x - o.x); const q = Math.round(a / (Math.PI / 12)) * (Math.PI / 12); if (Math.abs(a - q) * want < 12 / this.scale) a = q;
      this.snapTo = [o.x + Math.cos(a) * (inner || oi ? 0 : gearR(o)), o.y + Math.sin(a) * (inner || oi ? 0 : gearR(o))];
      return [o.x + Math.cos(a) * want, o.y + Math.sin(a) * want];
    }
    return null;
  }
  /** A block that lies straight: its lower edge on the half grid steps, so it stands on floors and on other blocks. */
  snapFlush(c, at) {
    if (this.snapTo || (c.rot || 0) % 90) return at;
    const up = Math.abs((c.rot || 0) % 180) === 90, h = (up ? c.props.w : c.props.h) / M / 2, y = Math.round((at[1] + h) * 2) / 2 - h;
    return [at[0], y];
  }
  snapMove(d, rx, ry, free) {
    const t = d.target, c0 = d.pts.find((q) => q.o.c === t);
    if (!t.type) return [Math.round(rx * 4) / 4, Math.round(ry * 4) / 4];
    if (free) { this.snapTo = null; return [Math.round(rx * 100) / 100, Math.round(ry * 100) / 100]; }
    const skip = new Set(d.pts.map((q) => q.o.c)), P = c0.o.P, alone = d.sel.size === 1;
    if (TYPES[t.type].annotation) { this.snapTo = null; return [Math.round(P[0][0] + rx) - P[0][0], Math.round(P[0][1] + ry) - P[0][1]]; }       // (a text joins nothing: whole steps, as in Circuit Lab)
    if (TYPES[t.type].drawn) { this.snapTo = null; return [Math.round(rx * 2) / 2, Math.round(ry * 2) / 2]; }
    if (this.app.optics) { const s = this.snapBench(P[0][0] + rx, P[0][1] + ry, skip); return [s[0] - P[0][0], s[1] - P[0][1]]; }
    if (alone && TYPES[t.type].gear) { const g = this.snapGear(t, P[0][0] + rx, P[0][1] + ry, skip); if (g) return [g[0] - P[0][0], g[1] - P[0][1]]; }
    if (alone) for (const p of P) { const s = this.snapPoint(p[0] + rx, p[1] + ry, skip); if (this.snapTo) return [s[0] - p[0], s[1] - p[1]]; }
    this.snapTo = null;
    let at = [Math.round((P[0][0] + rx) * 2) / 2, Math.round((P[0][1] + ry) * 2) / 2];
    if (TYPES[t.type].sized) at = this.snapFlush({ ...t }, at);
    return [at[0] - P[0][0], at[1] - P[0][1]];
  }

  /* ---------------- moving parts and what is joined to them ----------------
     The ends of other parts that are joined to what moves go along (a bar stretches), as wires do in Circuit
     Lab. With Alt, only what is selected moves: it comes apart from the rest. */
  beginMove(d, alone) {
    const app = this.app, S = app.scene, ids = new Set([...this.sel].filter((id) => !Live.heldByOther(id)));
    const comps = S.components.filter((c) => ids.has(c.id)), pics = S.pictures.filter((p) => ids.has(p.id));
    if (!comps.length && !pics.length) { this.drag = null; return; }
    d.sel = ids; d.alone = alone; d.dx = d.dy = 0; d.pts = [];
    const own = new Map(), of = (c) => { if (!own.has(c)) own.set(c, { c, P: pointsOf(c) }); return own.get(c); };
    for (const c of comps) pointsOf(c).forEach((p, k) => d.pts.push({ o: of(c), k }));
    if (!alone) for (const m of app.net?.meets || []) {
      if (!m.at.some((q) => ids.has(q.c.id)) && !m.on.some((id) => ids.has(id))) continue;
      for (const q of m.at) if (!ids.has(q.c.id) && !Live.heldByOther(q.c.id)) d.pts.push({ o: of(q.c), k: q.k });
    }
    d.pics = pics.map((p) => ({ p, x: p.x, y: p.y }));
    if (d.shift) d.axis = null;
    const follow = [...own.keys()].filter((c) => !ids.has(c.id)).map((c) => c.id);
    if (!Live.holdMove([...ids], follow)) { this.drag = null; app.toast('Someone else is working on that'); return; }
    d.holding = Live.on();
    d.box = this.boxOfSel(comps, pics);
  }
  beginJoint(d, alone) {
    const own = new Map(), of = (c) => { if (!own.has(c)) own.set(c, { c, P: pointsOf(c) }); return own.get(c); };
    const list = alone && d.own ? [d.own] : alone ? [d.joint.at.find((q) => q.c === d.target) || d.joint.at[0]] : d.joint.at;
    d.pts = list.map((q) => ({ o: of(q.c), k: q.k })); d.pics = [];
    if (!Live.hold([...own.keys()].map((c) => c.id))) { this.drag = null; this.app.toast('Someone else is working on that'); return; }
    d.holding = Live.on();
  }
  applyMove(d, dx, dy) {
    const by = new Map();
    for (const { o, k } of d.pts) { if (!by.has(o)) by.set(o, o.P.map((p) => p.slice())); const p = by.get(o)[k]; p[0] = o.P[k][0] + dx; p[1] = o.P[k][1] + dy; }
    for (const [o, P] of by) setPoints(o.c, P);
    for (const { p, x, y } of d.pics) { p.x = x + dx; p.y = y + dy; }
  }
  boxOfSel(comps, pics) {
    const b = [...comps.map(worldBox), ...pics.map((p) => [p.x, p.y, p.x + p.w, p.y + p.h])];
    return b.length ? [Math.min(...b.map((q) => q[0])), Math.min(...b.map((q) => q[1])), Math.max(...b.map((q) => q[2])), Math.max(...b.map((q) => q[3]))] : null;
  }
  moveGrip(d, wx, wy, free) {
    if (d.grip.kind === 'point') { const P = pointsOf(d.comp), p = this.snapPoint(wx, wy, new Set([d.comp]), free); P[d.grip.k] = p; setPoints(d.comp, P); return; }
    if (d.grip.kind === 'card') { const p = d.comp.props, r = (v) => Math.round(v * 4) / 4; p.cx = r(wx - d.grip.dx - d.comp.x) || 0.01; p.cy = r(wy - d.grip.dy - d.comp.y); return; }
    const c = d.comp, g = d.grip, s = (v) => (free ? Math.round(v * 100) / 100 : Math.max(0.5, Math.round(v * 2) / 2));
    if (g.kind === 'radius') c.props.r = +(s(dist2([c.x, c.y], [wx, wy])) * perStep(c)).toFixed(4);
    else if (g.move) g.move(c, wx, wy, free, this.app);
    else {                                          // a corner: the one across stays where it is
      const o = d.across ||= blockCorners(c)[(g.i + 2) % 4], [x, y] = turnBy(wx - o[0], wy - o[1], -(c.rot || 0)), w = s(Math.abs(x)), h = s(Math.abs(y));
      c.props.w = +(w * perStep(c)).toFixed(4); c.props.h = +(h * perStep(c)).toFixed(4);
      const [mx, my] = turnBy(([-1, 1, 1, -1][g.i] * w) / 2, ([-1, -1, 1, 1][g.i] * h) / 2, c.rot || 0);
      c.x = +(o[0] + mx).toFixed(4); c.y = +(o[1] + my).toFixed(4);
    }
  }
  holdFor(d) {
    const ids = d.kind === 'resize' ? [d.pic.id] : d.kind === 'grip' ? [d.comp.id] : null;
    if (!ids) return true;
    if (!Live.hold(ids)) { this.drag = null; this.app.toast('Someone else is working on that'); return false; }
    d.holding = Live.on();
    return true;
  }
  /** Someone else got hold of what is being dragged here: they keep it. */
  yieldHold() {
    const d = this.drag;
    if (!d) return;
    if (d.pts) this.applyMove(d, 0, 0);
    d.holding = false; this.drag = null; this.dirty = true;
    this.app.live();
  }

  toggleAt(sx, sy, touch) {
    const [wx, wy] = this.toWorld(sx, sy);
    const o = this.hitComp(wx, wy, touch) || this.hitPicture(wx, wy);
    if (!o) return;
    const ids = this.app.withGroups(new Set([o.id])), on = this.sel.has(o.id);
    for (const id of ids) on ? this.sel.delete(id) : this.sel.add(id);
    try { if (touch) navigator.vibrate?.(8); } catch { /* ignore */ }
    this.app.selectionChanged();
    this.dirty = true;
  }

  /* As in Circuit Lab, the way the box is drawn says what it takes. From left to right (yellow): what is
     entirely inside it. From right to left (blue): everything it touches. */
  boxSelect(d) {
    const x1 = Math.min(d.x1, d.x2), x2 = Math.max(d.x1, d.x2), y1 = Math.min(d.y1, d.y2), y2 = Math.max(d.y1, d.y2);
    const whole = d.x2 >= d.x1;
    const take = (a, b, c, e) => (whole ? a >= x1 && c <= x2 && b >= y1 && e <= y2 : a <= x2 && c >= x1 && b <= y2 && e >= y1);
    // (a long part: whether it runs through the box, not whether the box round it does)
    const cuts = (P) => P.some((a, i) => {
      const b = P[i + 1];
      if (!b) return P.length === 1 && take(a[0], a[1], a[0], a[1]);
      let t0 = 0, t1 = 1;
      for (const [p, q, lo, hi] of [[a[0], b[0], x1, x2], [a[1], b[1], y1, y2]]) {
        const v = q - p;
        if (!v) { if (p < lo || p > hi) return false; continue; }
        const u = (lo - p) / v, w = (hi - p) / v;
        t0 = Math.max(t0, Math.min(u, w)); t1 = Math.min(t1, Math.max(u, w));
      }
      return t0 <= t1;
    });
    this.sel = new Set(d.base);
    for (const c of this.app.scene.components) {
      if (Live.heldByOther(c.id)) continue;
      const el = this.app.elOf(c), P = el && !this.app.atStart ? nowPoints(el) : pointsOf(c);
      if (whole || !TYPES[c.type].pts || c.type === 'ground' || TYPES[c.type].drawn ? take(...this.boxNow(c)) : cuts(P)) this.sel.add(c.id);
    }
    for (const p of this.app.scene.pictures || []) if (!p.locked && !Live.heldByOther(p.id) && take(p.x, p.y, p.x + p.w, p.y + p.h)) this.sel.add(p.id);
    this.sel = this.app.withGroups(this.sel);
  }

  frame(dt) {
    let anim = false;
    this.follow();
    this.holdSheetCentre();
    if (this.viewAnim) {
      const a = this.viewAnim;
      a.s.step(dt); a.x.step(dt); a.y.step(dt);
      this.scale = a.s.value; this.ox = a.x.value; this.oy = a.y.value;
      if (a.s.done && a.x.done && a.y.done) this.viewAnim = null;
      anim = true;
      this.app.viewChanged?.();
    }
    if (this.inertia) {
      const k = Math.pow(0.988, dt * 1000);
      this.ox += this.inertia.vx * dt; this.oy += this.inertia.vy * dt;
      this.inertia.vx *= k; this.inertia.vy *= k;
      if (Math.hypot(this.inertia.vx, this.inertia.vy) < 20) this.inertia = null;
      anim = true;
      this.app.viewChanged?.();
    }
    if (this.laser.trail.length || this.pointersBusy) anim = true;
    // An optics scene: at once roughly, then finely when nothing has changed for a moment.
    const B = this.app.optics ? this.app.world : null;
    if (B && this.app.running) B.level = (B.cost ?? 999) < 40 ? 1 : 0;
    if (B && !this.app.running && B.solved !== null && B.solved < 1 && !this.drag && !this.viewAnim && !this.inertia && performance.now() - this.app.stillSince > 140) { B.level = 1; this.dirty = true; }
    if (anim || this.app.running || this.dirty) { this.dirty = false; this.render(dt); }
  }

  /** The view goes along with what is followed (space), as far beside it as it is moved by hand. */
  follow() {
    const id = this.app.lab && this.app.scene.settings.follow, e = id ? this.app.world?.els.get(id) : null; if (!e || !e.P[0]) { this.followed = null; return; }
    const [x, y] = e.P[0], l = this.followed; this.followed = { id, x, y }; if (!l || l.id !== id || (l.x === x && l.y === y)) return;
    const s = this.scale, dx = (l.x - x) * s, dy = (l.y - y) * s; this.ox += dx; this.oy += dy; this.dirty = true;
    if (this.viewAnim) { const a = this.viewAnim, k = a.s.target / s; a.x.value += dx; a.y.value += dy; a.x.target += dx * k; a.y.target += dy * k; }
  }
  /** Something in the middle of the view, with so many grid steps to each side of it. */
  centre(id, steps, animate = true) { const e = this.app.world?.els.get(id); if (!e) return; const [x, y] = e.P[0], n = this.app.insets(), w = this.W - n.left - n.right, h = this.H - n.top - n.bottom, s = steps ? clamp(Math.min(w, h) / 2 / steps, MIN_SCALE, MAX_SCALE) : this.scale; this.animateTo(s, n.left + w / 2 - x * s, n.top + h / 2 - y * s, animate); }
  render() {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (this.app.flight?.on) { this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); this.app.flight.render(this.ctx, this.W, this.H); if (this.app.flight.on) { this.drawPointers(performance.now()); return; } }
    const back = this.shiftPeerMoves();
    try { this.renderScene(this.ctx, { dpr: this.dpr, W: this.W, H: this.H, live: true }); }
    finally { for (const [o, was] of back.reverse()) Object.assign(o, was); }
    const now = performance.now();
    if (this.laser.trail.length) this.drawLaser(now);
    this.drawPointers(now);
  }

  /* What others are moving on a live scene is shown where their move has got to (it glides, see js/live.js),
     only for this frame: the scene itself changes when they let go. Returns what to put back. */
  shiftPeerMoves() {
    const back = [];
    if (!Live.on() || !this.app.atStart) return back;
    const c = this.app.scene;
    for (const h of Live.held()) {
      if (!h.dx && !h.dy) continue;
      for (const o of [...c.components, ...(c.pictures || [])]) if (h.ids.has(o.id) && !h.ends.has(o.id)) { back.push([o, { x: o.x, y: o.y }]); o.x += h.dx; o.y += h.dy; }
    }
    return back;
  }

  /* What others are working on (moving, reshaping, resizing): a dashed frame in their colour, with their name. */
  drawHeld(ctx) {
    if (!Live.on()) return;
    const c = this.app.scene, s = this.scale, held = Live.held();
    if (!held.length) return;
    ctx.save();
    ctx.setTransform(this.dpr * s, 0, 0, this.dpr * s, this.dpr * this.ox, this.dpr * this.oy);
    for (const h of held) {
      const b = this.boxOfSel(c.components.filter((o) => h.ids.has(o.id) && !h.ends.has(o.id)), (c.pictures || []).filter((p) => h.ids.has(p.id)));
      if (!b) continue;
      const pad = 0.45, [x1, y1, x2, y2] = b;
      ctx.save();
      ctx.setLineDash([7 / s, 5 / s]); ctx.strokeStyle = h.color; ctx.lineWidth = 2 / s;
      ctx.beginPath(); ctx.roundRect(x1 - pad, y1 - pad, x2 - x1 + 2 * pad, y2 - y1 + 2 * pad, 6 / s); ctx.stroke();
      if (h.name) {
        ctx.setLineDash([]);
        ctx.font = `600 ${12 / s}px ${FONT}`;
        const w = ctx.measureText(h.name).width + 14 / s, hh = 20 / s, bx = x1 - pad, by = y1 - pad - hh - 4 / s;
        ctx.fillStyle = h.color;
        ctx.beginPath(); ctx.roundRect(bx, by, w, hh, 7 / s); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(h.name, bx + 7 / s, by + hh / 2);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  /* ---------------- laser pointer (Whiteboard's) ----------------
     A red dot with a glow follows the pen, finger or mouse (the #laser element), trailing a short
     fading streak. Nothing is drawn on the board; on a live board the others see where it points. */
  laserAt(cx, cy) {
    const el = this.laser.el;
    el.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
    el.classList.add('on');
    if (Live.on()) el.style.setProperty('--lc', Live.myColor()); else el.style.removeProperty('--lc');
    const r = this.cv.getBoundingClientRect(), x = cx - r.left, y = cy - r.top, t = performance.now(), l = this.laser.trail[this.laser.trail.length - 1];
    if (!l || l.x !== x || l.y !== y) this.laser.trail.push({ x, y, t });
    this.app.livePointer?.(this.toWorld(x, y));
    this.dirty = true;
  }

  laserOff() { this.laser.el.classList.remove('on'); this.app.livePointer?.(null); }

  myLaserColor() { return Live.on() ? Live.myColor() : '#ff2a2a'; }

  /* The streak: one tapered ribbon, narrow and old at the tail, widest at the dot. */
  drawLaser(now) { this.drawTrail(this.laser.trail, this.myLaserColor(), now, null); }

  drawTrail(tr, color, now, toScreen, T = 175) {
    while (tr.length && now - tr[0].t > T) tr.shift();
    const P = [];
    for (const p0 of tr) { const p = toScreen ? toScreen(p0) : p0, l = P[P.length - 1]; if (p && (!l || Math.hypot(p.x - l.x, p.y - l.y) > 0.75)) P.push(p); }
    if (P.length < 2) return;
    const n = P.length, L = [], R = [], ctx = this.ctx;
    for (let i = 0; i < n; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(n - 1, i + 1)], len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const nx = -(b.y - a.y) / len, ny = (b.x - a.x) / len;
      const k = Math.max(0, 1 - (now - P[i].t) / T), hw = 0.2 + 1.8 * k * (0.35 + 0.65 * i / (n - 1));
      L.push(P[i].x + nx * hw, P[i].y + ny * hw); R.push(P[i].x - nx * hw, P[i].y - ny * hw);
    }
    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const c = parseInt(color.slice(1), 16);
    ctx.globalAlpha = 0.7; ctx.shadowColor = `rgba(${c >> 16}, ${(c >> 8) & 255}, ${c & 255}, 0.75)`; ctx.shadowBlur = 6; ctx.fillStyle = color;
    ctx.beginPath(); ctx.moveTo(L[0], L[1]);
    for (let i = 2; i < L.length; i += 2) ctx.lineTo(L[i], L[i + 1]);
    for (let i = R.length - 2; i >= 0; i -= 2) ctx.lineTo(R[i], R[i + 1]);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  /**
   * Draw the board into ctx at the current view (this.scale / ox / oy).
   * o.live: the interactive view (selection, hover, ghosts, peers, page tint).
   * o.bg: background colour (null: transparent). o.grid, o.pictures: whether to draw them.
   */
  renderScene(ctx, o) {
    const dpr = o.dpr || 1, s = this.scale, W = o.W, H = o.H;
    const app = this.app, settings = app.settings, C = this.colors, live = !!o.live;
    const board = app.scene.board, page = pageOf(board), moving = !app.atStart;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    // background: the desk around a sheet, the sheet itself
    if (live) { ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H); }
    else if (o.bg) { ctx.fillStyle = o.bg; ctx.fillRect(0, 0, W, H); }
    this.drawPattern(ctx, o, page, board);
    // a sheet: the board around the page tinted, the page's own edge
    if (live && page) {
      const [px, py] = this.toScreen(page.x, page.y);
      ctx.beginPath();
      ctx.rect(-1, -1, W + 2, H + 2);
      ctx.rect(px, py, page.w * s, page.h * s);
      ctx.fillStyle = C.outside; ctx.fill('evenodd');
      ctx.strokeStyle = C.edge; ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(px) + 0.5, Math.round(py) + 0.5, Math.round(page.w * s), Math.round(page.h * s));
    }

    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * this.ox, dpr * this.oy);
    // pictures (beneath everything)
    if (o.pictures ?? true) {
      for (const p of app.scene.pictures || []) {
        const img = app.imageEl(p.img);
        ctx.save();
        ctx.globalAlpha = p.opacity ?? 1;
        if (img) ctx.drawImage(img, p.x, p.y, p.w, p.h);
        else if (live) { ctx.fillStyle = C.grid; ctx.fillRect(p.x, p.y, p.w, p.h); }
        ctx.restore();
        if (live && this.sel.has(p.id)) {
          ctx.strokeStyle = C.accent; ctx.lineWidth = 2 / s; ctx.strokeRect(p.x, p.y, p.w, p.h);
          if (this.sel.size === 1) this.knob(ctx, p.x + p.w, p.y + p.h);
        }
      }
    }

    // how hard and how fast things are now: what the colours and the arrows are measured against
    const net = app.net;
    if (moving && net && (settings.loadColors || settings.forces || settings.speeds)) {
      let F = 1e-6, v = 1e-6;
      for (const l of net.loads || []) F = Math.max(F, Math.hypot(l.fx, l.fy));
      for (const b of net.world.dyn) v = Math.max(v, Math.hypot(b.vx, b.vy));
      const k = (a, b) => (b > a ? a + (b - a) * 0.4 : a + (b - a) * 0.01);
      this.most.F = Math.min(k(this.most.F, F), F * 6); this.most.v = Math.min(k(this.most.v, v), v * 6);
    }

    const g = makeG(ctx, this.colors, { print: this.print, load: (el, spring) => this.loadColor(el, spring) });
    const bench = app.optics ? net?.world : null, lab = app.lab ? net?.world : null, look = { px: 1 / s, live, view: [...this.toWorld(0, 0), ...this.toWorld(W, H)], editor: this };
    if (bench) { const t0 = performance.now(), v = bench.version; drawLight(g, bench.ready(), { rays: app.scene.settings.rays, pol: app.scene.settings.pol, px: 1 / s }); bench.fresh = bench.version !== v ? t0 : 0; }
    if (lab) try { lab.under(g, look); } catch (e) { console.error('drawing the world', e); }
    if (app.trails) this.drawTrails(ctx);
    for (const c of this.ordered()) this.drawPart(g, c, app.elOf(c), moving);
    this.drawJoints(g, moving);
    if (moving && net?.world.grains) this.drawGrains(g, net.world.grains);
    if (moving && net && !this.print) this.drawArrows(g);
    if (app.results && !moving) { g.fg = this.colors.fg; app.results.draw(this, g); }

    if (lab) { g.fg = this.colors.fg; g.sel = false; try { lab.over(g, look); } catch (e) { console.error('drawing the world', e); } this.drawCards(g, app.scene.components, (c) => app.elOf(c)); }
    if (bench) { this.drawCards(g, app.scene.components, (c) => app.elOf(c)); if (bench.fresh && bench.solved) bench.cost = performance.now() - bench.fresh; }

    if (live) this.drawTouch(ctx, g);
    // labels (screen space)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (settings.showValues && (s >= 9 || !live)) this.drawLabels(ctx, live);
    if (live) {
      this.drawHeld(ctx);
      if (this.hover && !this.drag && !this.placing && settings.tooltips) this.drawTooltip(ctx, this.hover);
    }
  }
  /* The pattern (Settings → Canvas): dots or grid lines on the grid steps, as in Whiteboard. */
  drawPattern(ctx, o, page, board) {
    const pattern = o.grid === undefined ? this.app.settings.gridStyle : o.grid ? 'dots' : 'none', s = this.scale, C = this.colors;
    if (pattern !== 'dots' && pattern !== 'lines') return;
    let step = 1;
    const fine = this.app.optics || !!this.app.lab?.fine, least = pattern === 'lines' ? 12 : 9;
    if (fine) step = [0.1, 0.5, 1, 5, 25, 125].find((q) => q * s >= least) || 125;           // (1 mm, 5 mm, 10 mm…)
    else while (step * s < least) step *= 5;
    const every = step === 0.5 ? 2 : step === 0.1 ? 10 : 5, big = (v) => Math.round(v / step) % every === 0;
    let [x0, y0] = this.toWorld(0, 0), [x1, y1] = this.toWorld(o.W, o.H);
    if (page && !(o.live && board.offPage)) { x0 = Math.max(x0, page.x); y0 = Math.max(y0, page.y); x1 = Math.min(x1, page.x + page.w); y1 = Math.min(y1, page.y + page.h); }
    ctx.beginPath();
    if (pattern === 'dots') {
      ctx.fillStyle = C.grid;
      const r = s > 30 ? 2 : 1.6;
      for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
        const px = x * s + this.ox;
        for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
          const rr = big(x) && big(y) ? r * 1.4 : fine && step < 1 ? r * 0.7 : r;
          ctx.rect(px - rr / 2, y * s + this.oy - rr / 2, rr, rr);
        }
      }
      ctx.fill();
    } else {
      for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) { const px = Math.round(x * s + this.ox) + 0.5; ctx.moveTo(px, y0 * s + this.oy); ctx.lineTo(px, y1 * s + this.oy); }
      for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) { const py = Math.round(y * s + this.oy) + 0.5; ctx.moveTo(x0 * s + this.ox, py); ctx.lineTo(x1 * s + this.ox, py); }
      ctx.strokeStyle = C.gridLine || C.grid; ctx.lineWidth = 1; ctx.stroke();
    }
  }
  knob(ctx, x, y, r = 6) { const s = this.scale; ctx.beginPath(); ctx.arc(x, y, r / s, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = this.colors.accent; ctx.lineWidth = 1.5 / s; ctx.stroke(); }
  /** Water, sand and the like, as they are now: each material in one go (so it is as clear where it is deep). */
  drawGrains(g, G) {
    const ctx = g.ctx, R = (G.s / M) * 0.5;
    for (const [m, key] of MATTERS.entries()) {
      const q = MATTER[key], base = g.print ? mix(g.bg, g.fg, 0.45) : q.color;
      for (let tone = 0; tone < (q.liquid ? 1 : 3); tone++) {
        ctx.beginPath();
        let any = false;
        const r = q.liquid ? R * 1.65 : q.bonds ? R * 1.35 : R * 1.06, small = r * this.scale < 1.6;
        for (let i = 0; i < G.n; i++) {
          if (G.mat[i] !== m || (!q.liquid && G.tone[i] !== tone)) continue;
          const x = G.x[i] / M, y = -G.y[i] / M;
          any = true;
          if (small) ctx.rect(x - r, y - r, 2 * r, 2 * r); else { ctx.moveTo(x + r, y); ctx.arc(x, y, r, 0, Math.PI * 2); }
        }
        if (!any) continue;
        ctx.globalAlpha = q.liquid ? 0.62 : 1;
        ctx.fillStyle = q.liquid || q.bonds ? base : mix(base, tone ? (tone === 1 ? '#ffffff' : '#000000') : base, 0.16);
        ctx.fill('nonzero'); ctx.globalAlpha = 1;
      }
    }
  }
  drawPart(g, c, el, moving) {
    if (moving && TYPES[c.type].fill) return;
    const ctx = g.ctx, d = TYPES[c.type], P0 = pointsOf(c), go = moving && el, graphed = this.app.settings.scope && !this.print && this.app.scope?.traces.find((t) => t.id === c.id);
    ctx.save();
    if (go && el.body) { const p = poseOf(el); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.translate(-p.x0, -p.y0); }
    const P = go && !el.body ? nowPoints(el) : P0;
    g.sel = this.sel.has(c.id); g.fg = g.sel ? this.colors.accent : this.colors.fg;
    if (g.sel || graphed) {
      const b = d.instrument ? ownBox(c) : boxOf(c, P), long = d.pts && c.type !== 'plate' && !d.drawn;
      ctx.beginPath();
      if (long) P.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
      else if (d.round || d.gear) ctx.arc(...(d.kind ? P[0] : [c.x, c.y]), (b[2] - b[0]) / 2 + 0.3, 0, Math.PI * 2);
      else ctx.roundRect(b[0] - 0.3, b[1] - 0.3, b[2] - b[0] + 0.6, b[3] - b[1] + 0.6, 0.35);
      if (graphed) { ctx.strokeStyle = graphed.color; ctx.globalAlpha = long ? 0.35 : 1; ctx.lineWidth = long ? 1.7 : 0.09; ctx.stroke(); ctx.globalAlpha = 1; }
      if (g.sel) { ctx.strokeStyle = ctx.fillStyle = this.colors.accent; ctx.globalAlpha = 0.14; if (long) { ctx.lineWidth = 1.5; ctx.stroke(); } else ctx.fill(); ctx.globalAlpha = 1; }
    }
    if (el?.loose) el.loose.forEach((on, k) => { if (on && ['spring', 'damper', 'rope', 'actuator'].includes(c.type)) { const [x, y] = P[k]; g.line(x - 0.5, y - 0.2, x + 0.5, y - 0.2, g.fg); for (let i = 0; i < 4; i++) g.line(x - 0.4 + i * 0.28, y - 0.2, x - 0.2 + i * 0.28, y - 0.48, g.fg, 0.7); } });
    d.draw(g, c, P, el);
    ctx.restore();
  }
  /** What the instruments of an optics scene show: pictures, curves, numbers. */
  drawCards(g, comps, elOf) {
    for (const c of comps) {
      const d = TYPES[c.type], el = elOf(c);
      if (!el?.world || (!d.card && !d.live)) continue;
      g.sel = this.sel?.has(c.id); g.fg = g.sel ? this.colors.accent : g.ink || this.colors?.fg || g.fg;
      const b = d.card && cardBox(c);
      g.ctx.save();
      try {
        if (b) d.card(g, c, el, b);
        if (d.live) { const t = d.live(el), o = ownBox(c); if (t) g.text(t, (o[0] + o[2]) / 2, o[3] + 0.75, { size: 0.8, color: g.sel ? g.fg : g.ink || this.colors?.fg }); }
      } catch (e) { console.error('drawing an instrument', e); }
      g.ctx.restore();
    }
  }
  /** The spots where bodies are pinned to one another. */
  drawJoints(g, moving) {
    for (const J of this.app.net?.joints || []) {
      if (J.n < 2 || J.covered) continue;
      const [x, y] = moving ? toBoardXY(...pointAt(J.p)) : [J.x, J.y];
      g.circle(x, y, 0.15, this.colors.fg, this.colors.bg);
    }
  }
  loadColor(el, spring) {
    if (!el || !this.app.settings.loadColors || this.app.atStart || this.print) return null;
    const F = spring ? el.spring?.now().F || 0 : el.axial || 0, t = Math.pow(clamp(Math.abs(F) / this.most.F, 0, 1), 0.6);
    if (t < 0.06) return null;
    return mix(spring ? this.colors.fg : this.colors.bg, F > 0 ? '#0a84ff' : '#ff3b30', spring ? 0.3 + 0.7 * t : 0.15 + 0.65 * t);
  }
  drawTrails(ctx) {
    ctx.lineWidth = Math.max(0.1, 1.5 / this.scale);
    for (const c of this.app.scene.components) {
      const t = c.type === 'pen' && this.app.trails.get(c.id);
      if (!t || t.length < 4) continue;
      ctx.beginPath();
      for (let i = 0; i < t.length; i += 3) (i ? ctx.lineTo(t[i], t[i + 1]) : ctx.moveTo(t[i], t[i + 1]));
      ctx.strokeStyle = TINTS[c.props.color] || TINTS.Red; ctx.globalAlpha = 0.85; ctx.stroke(); ctx.globalAlpha = 1;
    }
  }
  drawArrows(g) {
    const app = this.app, w = app.net.world, S = app.settings, long = clamp(90 / this.scale, 2, 7);
    if (S.speeds) for (const b of w.dyn) { const k = (long * 1) / this.most.v, [x, y] = toBoardXY(b.x, b.y); if (Math.hypot(b.vx, b.vy) * k > 0.15) arrow(g, [x, y], [x + b.vx * k, y - b.vy * k], '#30b553', 1.4); }
    if (S.forces) for (const l of app.net.loads || []) {
      if (l.b.fixed) continue;
      const k = long / this.most.F, [x, y] = toBoardXY(l.x, l.y);
      if (Math.hypot(l.fx, l.fy) * k > 0.15) arrow(g, [x, y], [x + l.fx * k, y - l.fy * k], '#ff9500', 1.2);
    }
    const h = w.hand;                               // the hand: a line from the pointer to where it pulls
    if (h) { const a = toBoardXY(...pointAt(h.p)), b = toBoardXY(h.x, h.y); g.line(...a, ...b, this.colors.accent, 1.2); g.circle(...a, 0.16, this.colors.accent, this.colors.accent); }
  }
  /** What only the one at the screen sees: handles, snapping, the part being put down, the selection box. */
  drawTouch(ctx, g) {
    const app = this.app, s = this.scale, C = this.colors, d = this.drag;
    // a selected group: a dashed outline around all of it
    if (this.sel.size > 1) {
      const boxes = new Map();
      const grow = (gid, b) => { const q = boxes.get(gid); boxes.set(gid, q ? [Math.min(q[0], b[0]), Math.min(q[1], b[1]), Math.max(q[2], b[2]), Math.max(q[3], b[3])] : b); };
      for (const c of app.scene.components) if (c.g?.length && this.sel.has(c.id)) grow(c.g[0], this.boxNow(c));
      for (const p of app.scene.pictures || []) if (p.g?.length && this.sel.has(p.id)) grow(p.g[0], [p.x, p.y, p.x + p.w, p.y + p.h]);
      ctx.save();
      ctx.setLineDash([6 / s, 4 / s]); ctx.strokeStyle = C.accent; ctx.lineWidth = 1.25 / s; ctx.globalAlpha = 0.8;
      for (const b of boxes.values()) { ctx.beginPath(); ctx.roundRect(b[0] - 0.6, b[1] - 0.6, b[2] - b[0] + 1.2, b[3] - b[1] + 1.2, 0.5); ctx.stroke(); }
      ctx.restore();
    }
    const one = this.theOne();
    if (one && !this.placing) for (const q of this.gripsOf(one)) { if (q.kind === 'turn') { ctx.beginPath(); ctx.moveTo(q.bx, q.by); ctx.lineTo(q.x, q.y); ctx.strokeStyle = C.accent; ctx.lineWidth = 1.5 / s; ctx.stroke(); } this.knob(ctx, q.x, q.y); }
    const fr = d && !['turn'].includes(d.kind) ? null : this.turnFrame();
    if (fr) {
      const k = this.knobOf(fr);
      ctx.save(); ctx.translate(...k.c); ctx.rotate((fr.a * Math.PI) / 180); ctx.beginPath(); ctx.rect(-fr.w / 2, -fr.h / 2, fr.w, fr.h); ctx.restore();
      ctx.moveTo(...k.top); ctx.lineTo(...k.knob); ctx.strokeStyle = C.accent; ctx.lineWidth = 1.25 / s; ctx.stroke();
      this.knob(ctx, ...k.knob, 6.5);
    }
    if (d?.kind === 'turn' && d.moved && d.to) {      // how far it has been turned (up is more than nothing, as angles are here)
      const t = `${-(d.comp ? d.comp.rot || 0 : d.now) || 0}°`, [x, y] = d.to;
      ctx.save(); ctx.font = `600 ${13 / s}px ${FONT}`; const w = ctx.measureText(t).width; ctx.fillStyle = C.accent; ctx.beginPath(); ctx.roundRect(x + 14 / s, y - 28 / s, w + 12 / s, 21 / s, 7 / s); ctx.fill(); ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(t, x + 20 / s, y - 17 / s); ctx.restore();
    }
    if (app.optics && this.guides?.length && (this.placing || (d?.moved && d.kind === 'move'))) { ctx.save(); ctx.setLineDash([5 / s, 4 / s]); ctx.strokeStyle = C.accent; ctx.lineWidth = 1 / s; for (const [a, b, c, e] of this.guides) { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, e); ctx.stroke(); } ctx.restore(); }
    const ring = (x, y) => { ctx.beginPath(); ctx.arc(x, y, Math.max(0.42, 10 / s), 0, Math.PI * 2); ctx.strokeStyle = C.accent; ctx.lineWidth = 2 / s; ctx.stroke(); };
    if (!d && this.hoverJoint && this.mouse.inside) ring(this.hoverJoint.x, this.hoverJoint.y);
    if ((this.placing || (d?.moved && (d.kind === 'move' || d.kind === 'joint'))) && this.snapTo) ring(...this.snapTo);
    const ep = this.errPulse;                         // where an error is, just gone to from the error list: red rings
    if (ep) {
      const k = (performance.now() - ep.t) / 1400;
      if (k >= 1) this.errPulse = null;
      else {
        for (const j of [0, 0.33]) {
          const q = (k + j) % 1;
          ctx.beginPath(); ctx.arc(ep.x, ep.y, 0.4 + q * 2.4, 0, Math.PI * 2);
          ctx.strokeStyle = '#ff3b30'; ctx.globalAlpha = (1 - q) * (1 - k * 0.6); ctx.lineWidth = 0.12; ctx.stroke();
        }
        ctx.globalAlpha = 1; this.dirty = true;
      }
    }
    if (this.placing && this.mouse.inside) this.drawGhost(g);
    if (d?.kind === 'box' && d.moved) {
      const x = Math.min(d.x1, d.x2), y = Math.min(d.y1, d.y2);
      ctx.beginPath(); ctx.roundRect(x, y, Math.max(Math.abs(d.x2 - d.x1), 0.01), Math.max(Math.abs(d.y2 - d.y1), 0.01), 0.2);
      const col = d.x2 >= d.x1 ? '#ffcc00' : C.accent;                    // (yellow: only what is entirely inside)
      ctx.fillStyle = col; ctx.globalAlpha = 0.1; ctx.fill(); ctx.globalAlpha = 0.9;
      ctx.strokeStyle = col; ctx.lineWidth = 1.5 / s; ctx.stroke(); ctx.globalAlpha = 1;
    }
  }

  drawGhost(g) {
    const p = this.placing, ctx = g.ctx;
    ctx.save(); ctx.globalAlpha = 0.65;
    g.sel = true; g.fg = this.colors.accent;
    if (p.sticker) {
      ctx.translate(p.x - p.cx, p.y - p.cy);
      for (const r of this.ordered(p.data.components || [])) { const c = this.app.accept('c', r); if (c) TYPES[c.type].draw(g, c, pointsOf(c), null); }
    } else if (pours(p, this.app)) {
      const [x, y] = this.drag?.kind === 'pour' ? this.drag.at : this.toWorld(this.mouse.sx, this.mouse.sy), r = this.app.brush / M, wipe = this.app.wiping;
      ctx.globalAlpha = 0.25; g.circle(x, y, r, wipe ? g.muted : MATTER[p.type].color, wipe ? null : MATTER[p.type].color); ctx.globalAlpha = 1; if (wipe) ctx.setLineDash([0.3, 0.2]); g.circle(x, y, r, wipe ? '#ff3b30' : g.fg);
    } else if (drawnOne(p) && !p.drop) {
      const [mx, my] = [p.x, p.y], C = p.free || p.path;
      if (C?.length) {
        const all = p.free ? C : [...C, [mx, my]];
        ctx.globalAlpha = 0.25; if (all.length > 2) { ctx.beginPath(); all.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.fillStyle = g.fg; ctx.fill(); }
        ctx.globalAlpha = 1; g.lw *= 1.3; g.poly(all, g.fg); g.lw /= 1.3;
        if (!p.free) { for (const [x, y] of C) g.circle(x, y, 0.13, g.fg, g.fg); if (C.length > 2) { ctx.beginPath(); ctx.arc(C[0][0], C[0][1], Math.max(0.35, 11 / this.scale), 0, Math.PI * 2); ctx.strokeStyle = g.fg; ctx.lineWidth = 2 / this.scale; ctx.stroke(); } }
      } else g.circle(mx, my, 0.16, g.fg, g.fg);
    } else if (p.from && twoEnded(p) && dist2([0, 0], p.q[p.q.length - 1]) < 0.3) g.circle(p.x, p.y, 0.2, g.fg, g.fg);
    else TYPES[p.type].draw(g, p, pointsOf(p), null);
    ctx.restore();
  }

  /* ---------------- others' laser pointers (Whiteboard's) ----------------
     A dot each, in their colour with their name, and its streak: only while their laser is out,
     and only on the sheet they point at. They are kept in grid units, so they stay on the right
     spot while the board is moved or zoomed. Their moves come ~30 times a second and the network
     delivers them unevenly (some late, some bunched up), so each is put on its own timeline, by when
     it was sent, and played back a little behind, along a smooth curve through them. */
  remotePointer(id, p) {
    const ps = this.pointers || (this.pointers = new Map());
    let q = ps.get(id);
    if (!p) { if (q) { q.el.remove(); ps.delete(id); this.dirty = true; } return; }
    if (!q) {
      q = { el: document.createElement('div'), trail: [] };
      q.el.className = 'laser'; q.el.setAttribute('aria-hidden', 'true');
      this.laser.el.after(q.el);
      ps.set(id, q);
    }
    if (q.sheet !== p.sheet) { q.trail = []; q.buf = []; }      // onto another sheet: its coordinates change
    q.sheet = p.sheet; q.color = p.color;
    q.el.style.setProperty('--lc', p.color);
    if (p.name) q.el.dataset.name = p.name; else delete q.el.dataset.name;
    const now = performance.now();
    // When it was sent, on my clock: the sender's time plus the smallest difference seen lately.
    let t = now;
    if (p.t != null) {
      const off = now - p.t;
      q.off = q.off == null || off < q.off ? off : q.off + Math.min(off - q.off, (now - q.got) * 0.02);
      t = p.t + q.off;
      q.late = Math.max(off - q.off, (q.late || 0) * 0.97);
    }
    q.got = now;
    const buf = q.buf || (q.buf = []), last = buf[buf.length - 1];
    if (!last) { q.x = p.x; q.y = p.y; }
    else if (t - last.t > 250) buf.push({ x: last.x, y: last.y, t: Math.max(last.t, t - 33) });   // it was resting: it sets off now
    if (buf.length && t <= buf[buf.length - 1].t) t = buf[buf.length - 1].t + 1;
    buf.push({ x: p.x, y: p.y, t });
    if (buf.length > 60) buf.splice(0, buf.length - 60);
    this.pointersBusy = true;
  }

  playPointer(q, now) {
    const b = q.buf, ph = now - (q.late == null ? 110 : Math.min(300, 45 + q.late));
    if (!b || !b.length) return false;
    while (b.length > 3 && b[2].t <= ph) b.shift();
    let i = 0;
    while (i < b.length - 1 && b[i + 1].t <= ph) i++;
    let x, y;
    if (i >= b.length - 1 || ph <= b[0].t) { const e = ph <= b[0].t ? b[0] : b[b.length - 1]; x = e.x; y = e.y; }
    else {
      const p0 = b[Math.max(0, i - 1)], p1 = b[i], p2 = b[i + 1], p3 = b[Math.min(b.length - 1, i + 2)];
      const u = (ph - p1.t) / (p2.t - p1.t), u2 = u * u, u3 = u2 * u;
      const cr = (a, c, d, e) => 0.5 * (2 * c + (d - a) * u + (2 * a - 5 * c + 4 * d - e) * u2 + (3 * c - a - 3 * d + e) * u3);
      x = cr(p0.x, p1.x, p2.x, p3.x); y = cr(p0.y, p1.y, p2.y, p3.y);
    }
    q.x = x; q.y = y;
    const l = q.trail[q.trail.length - 1];
    if (!l || l.x !== x || l.y !== y) q.trail.push({ x, y, t: now });
    return ph < b[b.length - 1].t;
  }

  drawPointers(now) {
    let busy = false;
    if (!this.pointers?.size) { this.pointersBusy = false; return; }
    const here = this.app.sheetPath?.() || '', r = this.cv.getBoundingClientRect();
    const toScreen = (p) => { const [x, y] = this.toScreen(p.x, p.y); return { x, y, t: p.t }; };
    for (const q of this.pointers.values()) {
      if (this.playPointer(q, now)) busy = true;
      const shown = q.sheet === here;
      q.el.classList.toggle('on', shown);
      if (!shown) continue;
      const [sx, sy] = this.toScreen(q.x, q.y);
      q.el.style.transform = `translate3d(${sx + r.left}px, ${sy + r.top}px, 0)`;
      if (q.trail.length) { this.drawTrail(q.trail, q.color, now, toScreen); busy = true; }
    }
    this.pointersBusy = busy;
  }

  /* The parts' names and values, each where it hides least: worked out when the scene or the zoom changes; while
     things move, each goes along with its part. */
  drawLabels(ctx, live) {
    const app = this.app, s = this.scale, names = app.settings.showNames, tr = (t) => t;
    const size = live ? clamp(s * 0.5, 9, 15) : s * 0.5, u = Math.round((size / s) * 25) / 25;
    let L = this.spots;
    if (!L || L.net !== app.net || L.of !== app.scene || L.u !== u || L.names !== names) L = this.spots = { net: app.net, of: app.scene, u, names, map: placeLabels(app.scene.components, u, names) };
    ctx.font = `500 ${size}px ${FONT}`; ctx.fillStyle = this.colors.muted; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
    for (const c of app.scene.components) {
      const p = L.map.get(c.id);
      if (!p || (((!app.atStart && !names) || (app.results && c.type === 'bar')) && TYPES[c.type].builds)) continue;
      const b = app.atStart ? ownBox(c) : this.boxNow(c), [px, py] = this.toScreen((b[0] + b[2]) / 2 + p.dx, (b[1] + b[3]) / 2 + p.dy);
      ctx.fillText(tr(p.text), px, py);
    }
  }

  drawTooltip(ctx, h) {
    ctx.__l10n = true;                                      // (the readouts' names are the app's: translated, js/lang.js)
    try { this.drawTooltipHere(ctx, h); } finally { ctx.__l10n = false; }
  }
  drawTooltipHere(ctx, h) {
    const app = this.app;
    if (!app.net || h.kind !== 'comp') return;
    const el = app.elOf(h.comp), def = TYPES[h.comp.type], lines = [[h.comp.name ? `${h.comp.name} · ${WB.l10n ? WB.l10n.t(def.name) : def.name}` : def.name, '']];
    if (def.annotation) return;
    if (el) for (const r of readout(h.comp, el, app.world)) lines.push(r);
    const pad = 8, lh = 17;
    ctx.font = `500 12px ${FONT}`;
    let w = 0;
    for (const [a, b] of lines) w = Math.max(w, ctx.measureText(a).width + (b ? ctx.measureText(b).width + 16 : 0));
    const W = w + pad * 2, H = lines.length * lh + pad * 2 - 4;
    let x = this.mouse.sx + 16, y = this.mouse.sy + 18;
    if (x + W > this.W - 8) x = this.mouse.sx - W - 12;
    if (y + H > this.H - 8) y = this.mouse.sy - H - 12;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.18)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 4;
    ctx.beginPath(); ctx.roundRect(x, y, W, H, 9);
    ctx.fillStyle = this.colors.tip; ctx.fill();
    ctx.restore();
    ctx.textBaseline = 'middle';
    lines.forEach(([a, b], i) => {
      const yy = y + pad + i * lh + 6;
      ctx.textAlign = 'left';
      ctx.font = i === 0 ? `600 12px ${FONT}` : `400 12px ${FONT}`;
      ctx.fillStyle = i === 0 ? this.colors.tipInk : this.colors.muted;
      ctx.fillText(a, x + pad, yy);
      if (b) { ctx.textAlign = 'right'; ctx.font = `500 12px ${FONT}`; ctx.fillStyle = this.colors.tipInk; ctx.fillText(b, x + W - pad, yy); }
    });
  }

  /**
   * Render a rectangle of the board (grid steps) into ctx for export.
   * opt: { x, y, w, h (grid), scale (px per grid step), style: 'live'|'print', bg, grid, pictures, dpr }
   */
  renderExport(ctx, opt) {
    const save = { scale: this.scale, ox: this.ox, oy: this.oy, sel: this.sel, hover: this.hover, colors: this.colors, print: this.print, drag: this.drag, placing: this.placing, spots: this.spots };
    try {
      this.scale = opt.scale; this.ox = -opt.x * opt.scale; this.oy = -opt.y * opt.scale;
      this.sel = new Set(); this.hover = null; this.drag = null; this.placing = null; this.spots = null;
      this.print = opt.style === 'print';
      const ink = opt.dark ? { fg: '#f5f5f7', muted: '#a1a1a6' } : { fg: '#1d1d1f', muted: '#6e6e73' };
      if (this.print) this.colors = { ...this.colors, ...PRINT_COLORS, ...(opt.dark ? { fg: '#f5f5f7', muted: '#c7c7cc', grid: 'rgba(255,255,255,0.2)' } : {}) };
      else this.colors = { ...this.colors, ...ink, grid: opt.dark ? 'rgba(235,235,245,0.16)' : 'rgba(60,60,67,0.22)' };
      const paper = opt.bg || (opt.dark ? '#1c1c1e' : '#ffffff');      // what the parts are filled with
      this.colors.bg = paper; this.colors.paper = paper; this.colors.panel = paper;
      this.renderScene(ctx, { dpr: opt.dpr || 1, W: opt.w * opt.scale, H: opt.h * opt.scale, bg: opt.bg, grid: opt.grid, pictures: opt.pictures, live: false });
    } finally { Object.assign(this, save); this.dirty = true; }
  }

  /** A part's icon in a small canvas (the dock). */
  static drawIcon(canvas, type, colors) {
    const dpr = window.devicePixelRatio || 1;
    const W = canvas.clientWidth || 44, H = canvas.clientHeight || 32;
    canvas.width = W * dpr; canvas.height = H * dpr;
    // (drawn once: kept in ordinary memory, where it outlives a restart of the browser's graphics process)
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const c = { id: '_icon', type, x: 0, y: 0, rot: 0, q: ICON_POINTS[type] || newPoints(type), props: { ...defaultProps(type), ...(ICON_PROPS[type] || {}), ...(TYPES[type].card ? { show: false } : {}) } };
    const b = boxOf(c), bw = b[2] - b[0], bh = b[3] - b[1];
    const s = Math.min((W - 6) / bw, (H - 6) / bh, 14);
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (W / 2 - ((b[0] + b[2]) / 2) * s), dpr * (H / 2 - ((b[1] + b[3]) / 2) * s));
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const g = makeG(ctx, colors, { lw: Math.max(0.08, 1.4 / s) });
    TYPES[type].draw(g, c, pointsOf(c), null);
  }

  /** A small preview of a scene (stickers, gallery thumbnails). */
  static thumbnail(data, colors, W = 240, H = 160, images) {
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    if (colors.fill) { ctx.fillStyle = colors.fill; ctx.fillRect(0, 0, W, H); }
    const comps = (data.components || []).filter((c) => TYPES[c.type]).map((c) => ({ ...c, q: c.q || newPoints(c.type), props: { ...defaultProps(c.type), ...c.props } }));
    const lab = KINDS[data.kind]?.lab ? buildLab({ kind: data.kind, components: comps, settings: sceneSettings(data.settings, data.kind) }).world : null; LabWorld.drawn = lab;
    try { lab?.preview?.(); } catch (e) { console.error(e); }
    const boxes = [...[lab?.bounds()].filter(Boolean), ...comps.map(worldBox), ...(data.pictures || []).map((p) => [p.x, p.y, p.x + p.w, p.y + p.h])];
    if (!boxes.length) { LabWorld.drawn = null; return cv; }
    const x1 = Math.min(...boxes.map((b) => b[0])), y1 = Math.min(...boxes.map((b) => b[1])), x2 = Math.max(...boxes.map((b) => b[2])), y2 = Math.max(...boxes.map((b) => b[3]));
    const pad = 1.2, s = Math.min(W / (x2 - x1 + pad * 2), H / (y2 - y1 + pad * 2), W / 12) * (KINDS[data.kind]?.lab ? 0.94 : 1);
    ctx.setTransform(s, 0, 0, s, W / 2 - ((x1 + x2) / 2) * s, H / 2 - ((y1 + y2) / 2) * s);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const p of data.pictures || []) {
      const img = images && images(p.img);
      if (img) { ctx.globalAlpha = p.opacity ?? 1; ctx.drawImage(img, p.x, p.y, p.w, p.h); ctx.globalAlpha = 1; }
      else { ctx.fillStyle = 'rgba(128,128,128,0.15)'; ctx.fillRect(p.x, p.y, p.w, p.h); }
    }
    const g = makeG(ctx, colors, { lw: Math.max(0.1, 1.4 / s) });
    const look = { px: 1.2 / s, live: false, thumb: true, view: [((x1 + x2) / 2) - W / 2 / s, ((y1 + y2) / 2) - H / 2 / s, ((x1 + x2) / 2) + W / 2 / s, ((y1 + y2) / 2) + H / 2 / s] };
    if (lab) try { lab.under(g, look); } catch (e) { console.error(e); }
    const bench = data.kind === 'optics' ? new OpticsWorld({ components: comps, settings: opticsSettings(data.settings || {}) }) : null;
    if (bench) bench.thumb = true;
    if (bench) try { drawLight(g, bench.ready(0), { rays: 5, pol: bench.scene.settings.pol, px: 1.2 / s }); } catch (e) { console.error(e); }
    for (const c of Editor.prototype.ordered(comps)) { ctx.save(); const el = (bench || lab)?.els.get(c.id) || null; try { TYPES[c.type].draw(g, c, lab && el ? el.P : pointsOf(c), el); } catch { /* ignore */ } ctx.restore(); }
    if (lab) { try { lab.over(g, look); } catch (e) { console.error(e); } g.ink = colors.fg; Editor.prototype.drawCards.call({ sel: null, colors }, g, comps, (c) => lab.els.get(c.id)); }
    LabWorld.drawn = null;
    if (bench) { g.ink = colors.fg; Editor.prototype.drawCards.call({ sel: null, colors }, g, comps, (c) => bench.els.get(c.id)); }
    return cv;
  }
}
