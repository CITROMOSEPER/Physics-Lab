'use strict';
// The parts: what each is, its values, its shape and its drawing. How they become a mechanism is js/build.js.
//
// The board is measured in grid steps; one step is 10 cm (M metres). On the board y points down, in the
// mechanics (js/physics.js) up.
//
// A part on the board: { id, type, x, y, q: [[dx, dy], …], rot, props, name }. (x, y) is its first point; q its
// other points, from the first (a bar's far end, a plate's corners, a rope's pulleys); rot, in degrees
// clockwise as seen, turns the parts that have one point.
//
// A part's definition:
//   type, name, cat, desc, prefix   (as in Circuit Lab)
//   props     [{ key, label, unit, def, type, min, max, … }]
//   pts       the other points a new one gets ([[dx, dy], …]); a part with `pts` is drawn from point to point
//   drawn     its outline is drawn by hand: any number of points
//   fill      full of this material at the start (js/grains.js)
//   body      (c) => { shapes, m, x, y, I }: a rigid body, in grid steps (js/build.js makes metres of it)
//   draw      (g, c, P, el): draws it on the board, in grid steps. P: where its points are now. A body is drawn as
//             it was built: the editor moves and turns the paper to where the body has got to.
//   label     (c) => what is written beside it (builds: only while building)
//   box       (c, P) => [x1, y1, x2, y2]      hit: (c, P, x, y, r) => is this spot on it
//   measures  what a graph can show of it: [{ key, label, unit, get(el, world) }]

const M = 0.1;                                  // metres in a grid step
const TYPES = {};
/** What a grid step is in the sizes of a part's values: 0.1 m, or what its kind of scene says (fields: 10 mm). */
const perStep = (c) => TYPES[c.type].per || M;
const CATEGORIES = ['Bodies', 'Joints', 'Springs and forces', 'Drives', 'Materials', 'Surroundings'];
const TINTS = { Blue: '#0a84ff', Green: '#30b553', Orange: '#ff9500', Red: '#ff3b30', Purple: '#af52de', Teal: '#30b0c7', Yellow: '#e6b800', Grey: '#8e8e93' };

const def = (d) => { d.props ||= []; TYPES[d.type] = d; return d; };
const defaultProps = (type) => { const o = {}; for (const p of TYPES[type].props) o[p.key] = p.def; return o; };

/** A part's points as built: the first is (x, y). */
const pointsOf = (c) => [[c.x, c.y], ...(c.q || []).map(([a, b]) => [c.x + a, c.y + b])];
const turnBy = (x, y, deg) => { const a = deg * Math.PI / 180, k = Math.cos(a), s = Math.sin(a); return [k * x - s * y, s * x + k * y]; };
/** A spot in the part's own frame (before it was turned) → on the board. */
const spot = (c, x, y) => { const [a, b] = turnBy(x, y, c.rot || 0); return [c.x + a, c.y + b]; };
const unspot = (c, x, y) => turnBy(x - c.x, y - c.y, -(c.rot || 0));
const dist2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const boxAround = (pts, pad = 0) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return [Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad]; };
const boxOf = (c, P = pointsOf(c)) => TYPES[c.type].box(c, P);
const worldBox = (c) => boxOf(c);
const segDist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1e-12), 0, 1); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
const alongPath = (P, x, y, r) => { for (let i = 1; i < P.length; i++) if (segDist([x, y], P[i - 1], P[i]) <= r) return true; return false; };
const inPoly = (P, x, y) => { let k = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) k = !k; return k; };
const polyArea = (P) => { let a = 0, cx = 0, cy = 0, I = 0; for (let i = 0; i < P.length; i++) { const [x0, y0] = P[i], [x1, y1] = P[(i + 1) % P.length], k = x0 * y1 - x1 * y0; a += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k; I += k * (x0 * x0 + x0 * x1 + x1 * x1 + y0 * y0 + y0 * y1 + y1 * y1); } a /= 2; return { a, cx: cx / (6 * a), cy: cy / (6 * a), I: I / 12 }; };

/* ---------- values many parts have ---------- */
const MASS = (d) => ({ key: 'm', label: 'Mass', unit: 'kg', def: d, min: 1e-4 });
const COLOR = (d) => ({ key: 'color', label: 'Color', type: 'color', def: d });
const FIXED = { key: 'fixed', label: 'Fixed', type: 'bool', def: false, tip: 'It stays where it is, whatever pushes it' };
const HITS = (d) => ({ key: 'hits', label: 'Collides', type: 'bool', def: d, tip: 'Bumps into the ground and the other parts that collide' });
const FRICTION = (when) => ({ key: 'mu', label: 'Friction', def: 0.5, min: 0, max: 5, when });
const BOUNCE = (when) => ({ key: 'e', label: 'Bounce', type: 'range', def: 0.2, min: 0, max: 1, step: 0.01, when });
const SPEED0 = [{ key: 'vx', label: 'Starting speed →', unit: 'm/s', def: 0, more: true }, { key: 'vy', label: 'Starting speed ↑', unit: 'm/s', def: 0, more: true }, { key: 'w', label: 'Starting spin ↺', unit: 'rad/s', def: 0, more: true }];
const hitting = (p) => p.hits;

const BODY_MEASURES = [
  { key: 'x', label: 'Position x', unit: 'm', get: (el) => el.body.x },
  { key: 'y', label: 'Position y', unit: 'm', get: (el) => el.body.y },
  { key: 'v', label: 'Speed', unit: 'm/s', get: (el) => Math.hypot(el.body.vx, el.body.vy) },
  { key: 'a', label: 'Angle', unit: '°', get: (el) => (el.body.a * 180) / Math.PI },
  { key: 'w', label: 'Spin', unit: 'rad/s', get: (el) => el.body.w },
  { key: 'ke', label: 'Motion energy', unit: 'J', get: (el) => { const b = el.body; return b.fixed ? 0 : 0.5 * b.m * (b.vx * b.vx + b.vy * b.vy) + 0.5 * b.I * b.w * b.w; } },
];

const lengthLabel = (c) => fmtQ(dist2([0, 0], c.q[0]) * M, 'm');
const LONG = { length: true };                  // (two ends: its length and direction can be typed in)

/* ================= bodies ================= */

const barWidth = 0.36;
def({
  type: 'bar', name: 'Bar', cat: 'Bodies', prefix: 'B', desc: 'A rigid link: whatever meets it, at its ends or along it, is pinned there', pts: [[6, 0]], ...LONG,
  props: [MASS(0.5), COLOR('Blue'), { key: 'slot', label: 'Slotted', type: 'bool', def: false, tip: 'What meets it along its length slides in it, instead of being pinned' }, { key: 'EI', label: 'Bending stiffness', unit: 'N·m²', def: 1000, min: 1e-3, tip: 'For the load analysis (E·I): how hard it is to bend. While moving, bars are rigid' }, HITS(false), FRICTION(hitting), BOUNCE(hitting), FIXED, ...SPEED0],
  body: (c) => { const [a, b] = pointsOf(c), L = dist2(a, b), r = barWidth; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, m: c.props.m, I: c.props.m * (L * L + 4 * r * r) / 12, shapes: [{ r, p: [a, b] }] }; },
  box: (c, P) => boxAround(P, barWidth), hit: (c, P, x, y, r) => segDist([x, y], P[0], P[1]) <= barWidth + r,
  draw(g, c, P, el) {
    const [a, b] = P, ctx = g.ctx, t = Math.atan2(b[1] - a[1], b[0] - a[0]), L = dist2(a, b), r = barWidth;
    ctx.save(); ctx.translate(a[0], a[1]); ctx.rotate(t);
    g.roundRect(-r, -r, L + 2 * r, 2 * r, r, g.fg, g.load(el) || g.tint(c.props.color));
    if (c.props.slot && L > 1.2) g.roundRect(0.5, -0.13, L - 1, 0.26, 0.13, g.fg, g.bg);
    ctx.restore();
  },
  label: lengthLabel, builds: true, measures: [...BODY_MEASURES, { key: 'N', label: 'Pull along it', unit: 'N', get: (el) => el.axial || 0 }],
});

def({
  type: 'plate', name: 'Plate', cat: 'Bodies', prefix: 'P', desc: 'A rigid triangle with a joint at each corner: a link that joins three', pts: [[6, 0], [3, -4]],
  props: [MASS(1), COLOR('Teal'), HITS(false), FRICTION(hitting), BOUNCE(hitting), FIXED, ...SPEED0],
  body: (c) => { const P = pointsOf(c), A = polyArea(P), k = Math.abs(A.a) > 1e-3; const x = k ? A.cx : (P[0][0] + P[1][0] + P[2][0]) / 3, y = k ? A.cy : (P[0][1] + P[1][1] + P[2][1]) / 3; return { x, y, m: c.props.m, I: c.props.m * Math.max(0.02, k ? A.I / A.a - x * x - y * y : 1), shapes: [{ r: 0.3, p: P }] }; },
  box: (c, P) => boxAround(P, 0.35), hit: (c, P, x, y, r) => inPoly(P, x, y) || alongPath([...P, P[0]], x, y, 0.35 + r),
  draw(g, c, P) { const ctx = g.ctx; ctx.save(); ctx.lineJoin = 'round'; ctx.beginPath(); P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.strokeStyle = g.fg; ctx.lineWidth = 0.7 + g.lw; ctx.stroke(); ctx.strokeStyle = ctx.fillStyle = g.tint(c.props.color); ctx.lineWidth = 0.7 - g.lw; ctx.stroke(); ctx.fill(); ctx.restore(); },
  label: (c) => fmtQ(c.props.m, 'kg'), measures: BODY_MEASURES,
});

/** An outline: straight from corner to corner. */
const outline = (g, P, line, fill) => { const ctx = g.ctx; ctx.save(); ctx.lineJoin = 'round'; ctx.beginPath(); P.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (line) { ctx.strokeStyle = line; ctx.lineWidth = g.lw; ctx.stroke(); } ctx.restore(); };
const DENSE = 8;                                // kg to a square metre: what a shape weighs when it is drawn
const shapeMass = (P) => Number(Math.max(0.01, Math.abs(polyArea(P).a) * M * M * DENSE).toPrecision(2));
/** Its outline without crossings: as drawn, or, when it crosses itself, stretched round. */
const cleanOutline = (P) => { const q = P.filter((a, i) => dist2(a, P[(i + 1) % P.length]) > 1e-3); return q.length < 3 ? P : crosses(q) ? hull(q) : q; };
def({
  type: 'shape', name: 'Shape', cat: 'Bodies', prefix: 'Y', desc: 'A body of any outline: draw it by hand, or click its corners', drawn: true, pts: [[5, 0], [6, 2.5], [2.5, 4], [-1, 2.5]],
  props: [MASS(1), COLOR('Purple'), HITS(true), FRICTION(hitting), BOUNCE(hitting), FIXED, SPEED0[0], SPEED0[1], { ...SPEED0[2], key: 'spin' }],
  body: (c) => {
    const P = cleanOutline(pointsOf(c)), A = polyArea(P), ok = Math.abs(A.a) > 1e-3;
    const Q = A.a < 0 ? P : [...P].reverse();         // (anticlockwise seen with y up)
    const list = ok ? pieces(Q.map(([x, y]) => [x, -y])) : null;
    return { x: ok ? A.cx : c.x, y: ok ? A.cy : c.y, m: c.props.m, I: ok ? c.props.m * Math.max(0.01, A.I / A.a - A.cx ** 2 - A.cy ** 2) : 1, shapes: (list || [{ p: hull(Q.map(([x, y]) => [x, -y])) }]).map((q) => ({ r: 0, p: q.p.map(([x, y]) => [x, -y]), open: q.open })) };
  },
  box: (c, P) => boxAround(P), hit: (c, P, x, y, r) => inPoly(P, x, y) || alongPath([...P, P[0]], x, y, r),
  draw(g, c, P) { outline(g, cleanOutline(P), g.fg, g.tint(c.props.color)); },
  label: (c) => fmtQ(c.props.m, 'kg'), measures: BODY_MEASURES,
});

const blockCorners = (c) => { const u = perStep(c), w = c.props.w / u / 2, h = c.props.h / u / 2; return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => spot(c, x, y)); };
def({
  type: 'block', name: 'Block', cat: 'Bodies', prefix: 'M', desc: 'A solid box that falls, slides and tips over', turns: true, sized: true,
  props: [MASS(1), { key: 'w', label: 'Width', unit: 'm', def: 0.4, min: 0.02 }, { key: 'h', label: 'Height', unit: 'm', def: 0.3, min: 0.02 }, COLOR('Orange'), HITS(true), FRICTION(hitting), BOUNCE(hitting), FIXED, SPEED0[0], SPEED0[1], { ...SPEED0[2], key: 'spin' }],
  body: (c) => ({ x: c.x, y: c.y, m: c.props.m, I: c.props.m * ((c.props.w / M) ** 2 + (c.props.h / M) ** 2) / 12, shapes: [{ r: 0, p: blockCorners(c) }] }),
  box: (c) => boxAround(blockCorners(c)), hit: (c, P, x, y, r) => { const [a, b] = unspot(c, x, y); return Math.abs(a) <= c.props.w / M / 2 + r && Math.abs(b) <= c.props.h / M / 2 + r; },
  draw(g, c) { const ctx = g.ctx, w = c.props.w / M, h = c.props.h / M; ctx.save(); ctx.translate(c.x, c.y); ctx.rotate((c.rot || 0) * Math.PI / 180); g.roundRect(-w / 2, -h / 2, w, h, Math.min(0.18, w / 4, h / 4), g.fg, g.tint(c.props.color)); ctx.restore(); },
  label: (c) => fmtQ(c.props.m, 'kg'), measures: BODY_MEASURES,
});

def({
  type: 'wheel', name: 'Wheel', cat: 'Bodies', prefix: 'W', desc: 'A wheel or a ball: it rolls, and turns about whatever is pinned to its middle', turns: true, round: true,
  props: [MASS(1), { key: 'r', label: 'Radius', unit: 'm', def: 0.15, min: 0.01 }, { key: 'kind', label: 'Weight', type: 'select', options: ['disc', 'rim'], names: { disc: 'Spread evenly', rim: 'In the rim' }, def: 'disc' }, COLOR('Grey'), HITS(true), FRICTION(hitting), BOUNCE(hitting), FIXED, SPEED0[0], SPEED0[1], { ...SPEED0[2], key: 'spin' }],
  body: (c) => { const r = c.props.r / M; return { x: c.x, y: c.y, m: c.props.m, I: c.props.m * r * r * (c.props.kind === 'rim' ? 1 : 0.5), shapes: [{ r, p: [[c.x, c.y]] }] }; },
  box: (c, P) => boxAround([P[0]], c.props.r / M), hit: (c, P, x, y, r) => dist2(P[0], [x, y]) <= c.props.r / M + r,
  draw(g, c) {
    const r = c.props.r / M, ctx = g.ctx;
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate((c.rot || 0) * Math.PI / 180);
    g.circle(0, 0, r, g.fg, g.tint(c.props.color));
    if (r > 0.6) { if (c.props.kind === 'rim') { g.circle(0, 0, r * 0.8, g.fg, g.bg); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.line(0, 0, Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.8, g.fg, 0.8); } } else { g.circle(0, 0, r * 0.78, g.soft); g.line(0, 0, r * 0.78, 0, g.fg); } } else g.line(0, 0, r, 0, g.fg);
    ctx.restore();
  },
  label: (c) => fmtQ(c.props.m, 'kg'), measures: BODY_MEASURES,
});

/** A gear's outline: teeth round a circle of radius r (their middle), pointing in or out. */
const gearPath = (ctx, r, n, inside) => {
  const h = (r * 2 / n), a = r + (inside ? -h * 0.9 : h * 0.9), d = r + (inside ? h * 1.1 : -h * 1.1), step = (Math.PI * 2) / n;
  for (let i = 0; i < n; i++) {
    const t = i * step;
    for (const [q, k] of [[d, -0.36], [a, -0.15], [a, 0.15], [d, 0.36]]) { const x = Math.cos(t + k * step) * q, y = Math.sin(t + k * step) * q; if (i || k !== -0.36) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
  }
  ctx.closePath();
};
const gearR = (c) => (c.props.n * c.props.mod) / 2 / M;             // the rolling (pitch) radius, in grid steps
const TEETH = (d) => ({ key: 'n', label: 'Teeth', type: 'int', def: d, min: 5, max: 200 });
const MODULE = { key: 'mod', label: 'Module', unit: 'm', def: 0.02, min: 0.001, tip: 'The tooth size: gears mesh when it is the same. The radius is teeth × module ÷ 2' };
def({
  type: 'gear', name: 'Gear', cat: 'Bodies', prefix: 'G', desc: 'Drag it beside another gear and they mesh', turns: true, gear: true,
  props: [TEETH(20), MODULE, MASS(1), COLOR('Green'), FIXED, { ...SPEED0[2], key: 'spin' }],
  body: (c) => { const r = gearR(c); return { x: c.x, y: c.y, m: c.props.m, I: c.props.m * r * r / 2, shapes: [{ r, p: [[c.x, c.y]] }] }; },
  box: (c, P) => boxAround([P[0]], gearR(c) + c.props.mod / M), hit: (c, P, x, y, r) => dist2(P[0], [x, y]) <= gearR(c) + r,
  draw(g, c) {
    const r = gearR(c), ctx = g.ctx;
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate((c.rot || 0) * Math.PI / 180);
    g.shape((q) => gearPath(q, r, c.props.n, false), g.fg, g.tint(c.props.color));
    if (r > 1) { g.circle(0, 0, r * 0.62, g.soft); g.circle(r * 0.42, 0, r * 0.09, g.fg, g.bg); }
    ctx.restore();
  },
  label: (c) => `${c.props.n}`, measures: BODY_MEASURES,
});
def({
  type: 'ring', name: 'Ring gear', cat: 'Bodies', prefix: 'R', desc: 'Teeth on the inside: smaller gears run round in it', turns: true, gear: true, inner: true,
  props: [TEETH(60), MODULE, MASS(2), COLOR('Purple'), FIXED, { ...SPEED0[2], key: 'spin' }],
  body: (c) => { const r = gearR(c); return { x: c.x, y: c.y, m: c.props.m, I: c.props.m * r * r * 1.1, shapes: [{ r: r * 1.1, p: [[c.x, c.y]] }] }; },
  box: (c, P) => boxAround([P[0]], gearR(c) + 0.8), hit: (c, P, x, y, r) => { const d = dist2(P[0], [x, y]), R = gearR(c); return d <= R + 0.8 + r && d >= R - 0.3 - r; },
  draw(g, c) {
    const r = gearR(c), ctx = g.ctx;
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate((c.rot || 0) * Math.PI / 180);
    ctx.beginPath(); ctx.arc(0, 0, r + 0.8, 0, Math.PI * 2); ctx.closePath(); gearPath(ctx, r, c.props.n, true);
    ctx.fillStyle = g.tint(c.props.color); ctx.fill('evenodd'); ctx.strokeStyle = g.fg; ctx.lineWidth = g.lw; ctx.stroke();
    ctx.restore();
  },
  label: (c) => `${c.props.n}`, measures: BODY_MEASURES,
});

/* ================= joints ================= */

const REACTION = [{ key: 'F', label: 'Force', unit: 'N', get: (el) => el.force || 0 }];
const hatch = (g, x1, x2, y, n) => { for (let i = 0; i <= n; i++) { const x = x1 + ((x2 - x1) * i) / n; g.line(x, y, x - 0.28, y + 0.35, g.fg, 0.7); } };
const atPoint = (r) => ({ box: (c, P) => boxAround([P[0]], r), hit: (c, P, x, y, t) => dist2(P[0], [x, y]) <= r * 0.8 + t * 0.6 });
def({
  type: 'anchor', name: 'Fixed pivot', cat: 'Joints', prefix: 'A', desc: 'Pins what it is put on to the board: it can turn about it, not leave', small: true, turns: true,
  box: (c) => boxAround([[-0.8, -0.4], [0.8, -0.4], [0.8, 1.25], [-0.8, 1.25]].map(([x, y]) => spot(c, x, y))), hit: (c, P, x, y, t) => dist2(P[0], [x, y]) <= 0.6 + t * 0.6 || dist2(spot(c, 0, 0.6), [x, y]) < 0.55,
  draw(g, c, P) { const ctx = g.ctx; ctx.save(); ctx.translate(...P[0]); ctx.rotate(((c.rot || 0) * Math.PI) / 180); g.poly([[0, 0], [0.6, 0.85], [-0.6, 0.85]], g.fg, true, g.bg); g.line(-0.8, 0.85, 0.8, 0.85, g.fg); hatch(g, -0.55, 0.75, 0.85, 4); g.circle(0, 0, 0.24, g.fg, g.bg); ctx.restore(); },
  measures: REACTION,
});
def({
  type: 'pin', name: 'Pin', cat: 'Joints', prefix: 'J', desc: 'Pins together the parts that lie over each other here, like a wheel to a cart. They can turn', small: true,
  ...atPoint(0.4),
  draw(g, c, P) { g.circle(P[0][0], P[0][1], 0.3, g.fg, g.bg); g.circle(P[0][0], P[0][1], 0.1, g.fg, g.fg); },
});
def({
  type: 'rail', name: 'Rail', cat: 'Joints', prefix: 'S', desc: 'A straight guide: the joints on it slide along it. A block on it slides without turning', pts: [[8, 0]], ...LONG, under: true,
  props: [{ key: 'ends', label: 'Stops at the ends', type: 'bool', def: true }, { key: 'mu', label: 'Friction', def: 0, min: 0, max: 5, hidden: true }],
  box: (c, P) => boxAround(P, 0.4), hit: (c, P, x, y, r) => segDist([x, y], P[0], P[1]) <= 0.2 + r,
  draw(g, c, P) {
    const [a, b] = P, ctx = g.ctx, L = dist2(a, b);
    ctx.save(); ctx.translate(a[0], a[1]); ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
    g.line(0, -0.16, L, -0.16, g.fg); g.line(0, 0.16, L, 0.16, g.fg);
    if (c.props.ends !== false) { g.line(0, -0.36, 0, 0.36, g.fg, 1.4); g.line(L, -0.36, L, 0.36, g.fg, 1.4); }
    ctx.restore();
  },
  label: lengthLabel, builds: true, measures: REACTION,
});
def({
  type: 'roller', name: 'Roller support', cat: 'Joints', prefix: 'O', desc: 'Holds up what it is put on, and lets it move along and turn', small: true, turns: true,
  box: (c) => boxAround([[-0.8, -0.4], [0.8, -0.4], [0.8, 1.35], [-0.8, 1.35]].map(([x, y]) => spot(c, x, y))), hit: (c, P, x, y, t) => dist2(P[0], [x, y]) <= 0.6 + t * 0.6 || dist2(spot(c, 0, 0.7), [x, y]) < 0.6,
  draw(g, c, P) { const ctx = g.ctx; ctx.save(); ctx.translate(...P[0]); ctx.rotate(((c.rot || 0) * Math.PI) / 180); g.poly([[0, 0], [0.55, 0.7], [-0.55, 0.7]], g.fg, true, g.bg); for (const x of [-0.32, 0.32]) g.circle(x, 0.88, 0.17, g.fg, g.bg); g.line(-0.8, 1.06, 0.8, 1.06, g.fg); hatch(g, -0.5, 0.75, 1.06, 4); g.circle(0, 0, 0.24, g.fg, g.bg); ctx.restore(); },
  measures: REACTION,
});
def({
  type: 'clamp', name: 'Clamp', cat: 'Joints', prefix: 'I', desc: 'Builds what it is put on into the wall: it can neither turn nor move there', small: true, turns: true,
  box: (c) => boxAround([[-0.6, -1.1], [0.35, -1.1], [0.35, 1.1], [-0.6, 1.1]].map(([x, y]) => spot(c, x, y))), hit(c, P, x, y, t) { const [a, b] = unspot(c, x, y); return a > -0.6 - t && a < 0.4 + t && Math.abs(b) < 1.1 + t; },
  draw(g, c, P) { const ctx = g.ctx; ctx.save(); ctx.translate(...P[0]); ctx.rotate(((c.rot || 0) * Math.PI) / 180); g.line(0, -1.1, 0, 1.1, g.fg, 1.8); for (let i = 0; i <= 6; i++) { const y = -0.95 + i * 0.33; g.line(0, y, -0.4, y + 0.3, g.fg, 0.7); } g.circle(0, 0, 0.16, g.fg, g.fg); ctx.restore(); },
  measures: [...REACTION, { key: 'T', label: 'Torque', unit: 'N·m', get: (el) => el.torque || 0 }],
});
def({
  type: 'weld', name: 'Weld', cat: 'Joints', prefix: 'X', desc: 'Makes the parts that meet here one: they can’t turn against each other', small: true,
  ...atPoint(0.5),
  draw(g, c, P) { const [x, y] = P[0]; g.roundRect(x - 0.34, y - 0.34, 0.68, 0.68, 0.12, g.fg, g.bg); g.line(x - 0.18, y - 0.18, x + 0.18, y + 0.18, g.fg); g.line(x + 0.18, y - 0.18, x - 0.18, y + 0.18, g.fg); },
  measures: [{ key: 'T', label: 'Torque', unit: 'N·m', get: (el) => el.torque || 0 }],
});
const MOUNT = { key: 'mount', label: 'Mounted on', type: 'select', options: ['board', 'part'], names: { board: 'The board', part: 'The part beneath' }, def: 'board' };
const spiral = (g, x, y, r, turns = 2.2) => { const ctx = g.ctx; ctx.beginPath(); for (let i = 0; i <= 60; i++) { const t = (i / 60) * turns * Math.PI * 2, q = 0.15 + (r - 0.15) * (i / 60); ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(t) * q, y + Math.sin(t) * q); } ctx.strokeStyle = g.fg; ctx.lineWidth = g.lw; ctx.stroke(); };
def({
  type: 'twist', name: 'Torsion spring', cat: 'Springs and forces', prefix: 'Q', desc: 'A joint that springs back to the angle it was built at', small: true,
  props: [{ key: 'k', label: 'Stiffness', unit: 'N·m/rad', def: 5, min: 0 }, { key: 'c', label: 'Damping', unit: 'N·m·s/rad', def: 0.05, min: 0 }, { key: 'rest', label: 'Wound up by', unit: '°', def: 0 }, MOUNT],
  ...atPoint(0.8),
  draw(g, c, P) { const [x, y] = P[0]; g.circle(x, y, 0.78, g.fg, g.bg); spiral(g, x, y, 0.7); },
  label: (c) => fmtQ(c.props.k, 'N·m/rad'),
  measures: [{ key: 'T', label: 'Torque', unit: 'N·m', get: (el) => (el.twist ? el.twist.now().T : 0) }, { key: 'a', label: 'Angle', unit: '°', get: (el) => (el.twist ? (el.twist.now().a * 180) / Math.PI : 0) }],
});

/* ================= drives ================= */

def({
  type: 'motor', name: 'Motor', cat: 'Drives', prefix: 'D', desc: 'Turns the wheel, gear or bar it is put on', small: true,
  props: [
    { key: 'mode', label: 'It keeps', type: 'select', options: ['speed', 'swing', 'torque'], names: { speed: 'A steady speed', swing: 'Swinging to and fro', torque: 'A steady torque' }, def: 'speed' },
    { key: 'rpm', label: 'Speed', unit: 'rpm', def: 60, when: (p) => p.mode === 'speed' },
    { key: 'amp', label: 'Swing', unit: '°', def: 30, when: (p) => p.mode === 'swing' }, { key: 'f', label: 'Frequency', unit: 'Hz', def: 1, min: 0, when: (p) => p.mode === 'swing' },
    { key: 'T', label: 'Torque', unit: 'N·m', def: 1, when: (p) => p.mode === 'torque' },
    { key: 'max', label: 'Largest torque', unit: 'N·m', def: 0, min: 0, when: (p) => p.mode === 'speed', tip: '0: as much as it takes' }, MOUNT,
  ],
  ...atPoint(0.95),
  draw(g, c, P) {
    const [x, y] = P[0], ctx = g.ctx, r = 0.85, back = (c.props.mode === 'torque' ? c.props.T : c.props.mode === 'speed' ? c.props.rpm : 1) < 0 ? -1 : 1;
    g.circle(x, y, r, g.fg, g.bg);
    ctx.beginPath(); ctx.arc(x, y, r * 0.62, back > 0 ? -0.4 : Math.PI + 0.4, back > 0 ? Math.PI * 1.15 : -Math.PI * 0.15, back > 0); ctx.strokeStyle = g.on; ctx.lineWidth = g.lw * 1.3; ctx.stroke();
    const t = back > 0 ? Math.PI * 1.15 : -Math.PI * 0.15, ex = x + Math.cos(t) * r * 0.62, ey = y + Math.sin(t) * r * 0.62, d = t - back * Math.PI / 2;
    ctx.beginPath(); ctx.moveTo(ex + Math.cos(d) * 0.26, ey + Math.sin(d) * 0.26); ctx.lineTo(ex + Math.cos(d + 2.3) * 0.22, ey + Math.sin(d + 2.3) * 0.22); ctx.lineTo(ex + Math.cos(d - 2.3) * 0.22, ey + Math.sin(d - 2.3) * 0.22); ctx.closePath(); ctx.fillStyle = g.on; ctx.fill();
    g.circle(x, y, 0.16, g.fg, g.fg);
  },
  label: (c) => { const p = c.props; return p.mode === 'speed' ? fmtQ(p.rpm, 'rpm') : p.mode === 'swing' ? `±${fmtQ(p.amp, '°')}` : fmtQ(p.T, 'N·m'); },
  measures: [
    { key: 'T', label: 'Torque', unit: 'N·m', get: (el, w) => (el.motor ? el.motor.torque(w) : 0) },
    { key: 'n', label: 'Speed', unit: 'rpm', get: (el) => (el.motor ? (el.motor.turning() * 30) / Math.PI : 0) },
    { key: 'P', label: 'Power', unit: 'W', get: (el, w) => (el.motor ? el.motor.torque(w) * el.motor.turning() : 0) },
  ],
});
const cylinder = (g, a, b, body, rod) => {            // a cylinder from a, and a rod out of it to b
  const ctx = g.ctx, L = dist2(a, b);
  ctx.save(); ctx.translate(a[0], a[1]); ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
  g.line(0, 0, L * body.from, 0, g.fg); g.line(L, 0, L * rod, 0, g.fg);
  body.draw(L); ctx.restore();
  for (const p of [a, b]) g.circle(p[0], p[1], 0.18, g.fg, g.bg);
};
def({
  type: 'actuator', name: 'Actuator', cat: 'Drives', prefix: 'H', desc: 'A cylinder that pushes and pulls its two ends', pts: [[6, 0]], ...LONG,
  props: [
    { key: 'mode', label: 'It moves', type: 'select', options: ['swing', 'out', 'force'], names: { swing: 'To and fro', out: 'Out, once', force: 'With a steady push' }, def: 'swing' },
    { key: 's', label: 'Stroke', unit: 'm', def: 0.2, when: (p) => p.mode !== 'force' }, { key: 'f', label: 'Frequency', unit: 'Hz', def: 0.5, min: 0, when: (p) => p.mode === 'swing' },
    { key: 'v', label: 'Speed', unit: 'm/s', def: 0.2, min: 0.001, when: (p) => p.mode === 'out' }, { key: 'F', label: 'Push', unit: 'N', def: 20, when: (p) => p.mode === 'force' },
  ],
  box: (c, P) => boxAround(P, 0.5), hit: (c, P, x, y, r) => segDist([x, y], P[0], P[1]) <= 0.4 + r,
  draw(g, c, P) { const p0 = pointsOf(c), L0 = dist2(p0[0], p0[1]); cylinder(g, P[0], P[1], { from: 0, draw: (L) => { const w = Math.min(L0 * 0.62, L * 0.95); g.line(w, 0, L, 0, g.fg, 2); g.roundRect(0.1, -0.38, w, 0.76, 0.14, g.fg, g.tint('Yellow')); } }, 1); },
  measures: [{ key: 'F', label: 'Push', unit: 'N', get: (el, w) => (el.push ? el.push(w) : 0) }, { key: 'L', label: 'Length', unit: 'm', get: (el) => el.long() }],
});
def({
  type: 'belt', name: 'Belt', cat: 'Drives', prefix: 'V', desc: 'From the middle of one wheel or gear to another: they turn together, without slipping', pts: [[6, 0]], under: true,
  props: [{ key: 'cross', label: 'Crossed', type: 'bool', def: false }],
  box: (c, P) => boxAround(P, 1), hit: (c, P, x, y, r) => segDist([x, y], P[0], P[1]) <= 0.2 + r,
  draw(g, c, P, el) {
    const [a, b] = P, r1 = el?.r1 ?? 0.8, r2 = el?.r2 ?? 0.8, t = Math.atan2(b[1] - a[1], b[0] - a[0]), L = dist2(a, b), ctx = g.ctx, x = c.props.cross ? -1 : 1;
    if (L < Math.abs(r1 - x * r2) + 0.01) return;
    const k = Math.acos(clamp((r1 - x * r2) / L, -1, 1)), at = (p, r, q) => [p[0] + Math.cos(q) * r, p[1] + Math.sin(q) * r];
    ctx.beginPath(); ctx.setLineDash([]);
    for (const s of [1, -1]) { const p = at(a, r1, t + s * k), q = at(b, x * r2, t + s * k); ctx.moveTo(...p); ctx.lineTo(...q); }
    ctx.moveTo(...at(a, r1, t + k)); ctx.arc(a[0], a[1], r1, t + k, t - k + Math.PI * 2);
    const j = c.props.cross ? Math.PI - k : k; ctx.moveTo(...at(b, r2, t - j)); ctx.arc(b[0], b[1], r2, t - j, t + j);
    ctx.strokeStyle = g.fg; ctx.lineWidth = g.lw * 2; ctx.stroke();
  },
});

/* ================= springs and forces ================= */

const STRETCH = [{ key: 'F', label: 'Force', unit: 'N', get: (el) => (el.spring ? el.spring.now().F : 0) }, { key: 'L', label: 'Length', unit: 'm', get: (el) => el.long() }, { key: 'v', label: 'Stretching speed', unit: 'm/s', get: (el) => (el.spring ? el.spring.now().v : 0) }];
def({
  type: 'spring', name: 'Spring', cat: 'Springs and forces', prefix: 'K', desc: 'Pulls back to its own length; with damping, a shock absorber', pts: [[0, 5]], ...LONG,
  props: [{ key: 'k', label: 'Stiffness', unit: 'N/m', def: 100, min: 0 }, { key: 'c', label: 'Damping', unit: 'N·s/m', def: 0, min: 0 }, { key: 'relaxed', label: 'Relaxed as drawn', type: 'bool', def: true }, { key: 'L0', label: 'Own length', unit: 'm', def: 0.4, min: 0, when: (p) => !p.relaxed }],
  box: (c, P) => boxAround(P, 0.55), hit: (c, P, x, y, r) => segDist([x, y], P[0], P[1]) <= 0.45 + r,
  draw(g, c, P, el) {
    const [a, b] = P, ctx = g.ctx, L = dist2(a, b), p0 = pointsOf(c), n = clamp(Math.round(dist2(p0[0], p0[1]) * 1.6), 4, 14), e = Math.min(0.6, L * 0.12), w = 0.42, s = (L - 2 * e) / n;
    ctx.save(); ctx.translate(a[0], a[1]); ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
    if (c.props.c > 0) { g.line(0, 0, L, 0, g.soft, 1.6); g.roundRect(L * 0.3, -0.2, L * 0.4, 0.4, 0.08, g.soft, g.bg); }
    const pts = [[0, 0], [e, 0]]; for (let i = 0; i < n; i++) pts.push([e + s * (i + 0.25), -w], [e + s * (i + 0.75), w]); pts.push([L - e, 0], [L, 0]);
    g.poly(pts, g.load(el, true) || g.fg); ctx.restore();
    for (const p of [a, b]) g.circle(p[0], p[1], 0.14, g.fg, g.bg);
  },
  label: (c) => fmtQ(c.props.k, 'N/m'), measures: STRETCH,
});
def({
  type: 'damper', name: 'Damper', cat: 'Springs and forces', prefix: 'C', desc: 'Resists motion: the faster its ends move, the harder', pts: [[0, 5]], ...LONG,
  props: [{ key: 'c', label: 'Damping', unit: 'N·s/m', def: 5, min: 0 }],
  box: (c, P) => boxAround(P, 0.5), hit: (c, P, x, y, r) => segDist([x, y], P[0], P[1]) <= 0.4 + r,
  draw(g, c, P) { cylinder(g, P[0], P[1], { from: 0.28, draw: (L) => { const p0 = pointsOf(c), L0 = dist2(p0[0], p0[1]), x0 = L0 * 0.28, w = L0 * 0.44; void L; g.poly([[x0 + w, -0.38], [x0, -0.38], [x0, 0.38], [x0 + w, 0.38]], g.fg, false, g.bg); const q = clamp(L - L0 * 0.5, x0 + 0.1, L); g.line(q, -0.3, q, 0.3, g.fg, 1.6); g.line(q, 0, L, 0, g.fg); } }, 1); },
  label: (c) => fmtQ(c.props.c, 'N·s/m'), measures: STRETCH,
});
def({
  type: 'rope', name: 'Rope', cat: 'Springs and forces', prefix: 'L', desc: 'Pulls when it is tight, never pushes. It can run over pulleys', pts: [[0, 5]], ...LONG,
  props: [{ key: 'over', label: 'Pulleys', type: 'int', def: 0, min: 0, max: 6 }, { key: 'slack', label: 'Extra length', unit: 'm', def: 0, min: 0 }],
  box: (c, P) => boxAround(P, 0.3), hit: (c, P, x, y, r) => alongPath(P, x, y, 0.15 + r),
  draw(g, c, P, el) {
    const ctx = g.ctx, extra = Math.max(0, el?.rope ? el.rope.gap / M : c.props.slack / M), full = P.slice(1).reduce((s, p, i) => s + dist2(p, P[i]), 0);
    ctx.beginPath(); ctx.moveTo(...P[0]);
    for (let i = 1; i < P.length; i++) { const d = dist2(P[i], P[i - 1]), sag = extra > 1e-3 ? Math.sqrt(0.375 * d * extra * (d / (full || 1))) : 0; if (sag > 0.02) ctx.quadraticCurveTo((P[i][0] + P[i - 1][0]) / 2, (P[i][1] + P[i - 1][1]) / 2 + 2 * sag, ...P[i]); else ctx.lineTo(...P[i]); }
    ctx.strokeStyle = g.fg; ctx.lineWidth = g.lw * 1.2; ctx.stroke();
    P.forEach((p, i) => { if (i && i < P.length - 1) { g.circle(p[0], p[1], 0.34, g.fg, g.bg); g.circle(p[0], p[1], 0.08, g.fg, g.fg); } else g.circle(p[0], p[1], 0.14, g.fg, g.bg); });
  },
  measures: [{ key: 'F', label: 'Pull', unit: 'N', get: (el, w) => (el.rope ? w.contacts.find((q) => q.src === el.rope)?.rows[0].F || 0 : 0) }],
});
const arrow = (g, a, b, col, w = 1.6) => { const d = dist2(a, b); if (d < 0.05) return; const t = Math.atan2(b[1] - a[1], b[0] - a[0]), h = Math.min(0.55, d * 0.6), ctx = g.ctx; g.line(a[0], a[1], b[0] - Math.cos(t) * h * 0.8, b[1] - Math.sin(t) * h * 0.8, col, w); ctx.beginPath(); ctx.moveTo(...b); for (const s of [2.72, -2.72]) ctx.lineTo(b[0] + Math.cos(t + s) * h, b[1] + Math.sin(t + s) * h); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); };
def({
  type: 'force', name: 'Force', cat: 'Springs and forces', prefix: 'F', desc: 'A steady push on the part its tail is on, the way the arrow points', pts: [[4, 0]],
  props: [{ key: 'F', label: 'Force', unit: 'N', def: 10 }, { key: 'turns', label: 'Turns with the part', type: 'bool', def: false }],
  box: (c, P) => boxAround(P, 0.4), hit: (c, P, x, y, r) => segDist([x, y], P[0], P[1]) <= 0.25 + r,
  draw(g, c, P) { arrow(g, P[0], P[1], g.sel ? g.fg : '#ff3b30', 1.8); g.circle(P[0][0], P[0][1], 0.14, g.fg, g.bg); },
  label: (c) => fmtQ(c.props.F, 'N'),
});

def({
  type: 'spread', name: 'Spread load', cat: 'Springs and forces', prefix: 'U', desc: 'A load along a bar, so much on every metre: from end to end of where it lies', pts: [[6, 0]], ...LONG,
  props: [{ key: 'q1', label: 'At its start', unit: 'N/m', def: 20 }, { key: 'q2', label: 'At its end', unit: 'N/m', def: 20 }],
  box(c, P) { const b = boxAround(P, 0.2); b[1] -= 1.9; return b; }, hit(c, P, x, y, r) { return inPoly([P[0], P[1], [P[1][0], P[1][1] - 1.7], [P[0][0], P[0][1] - 1.7]], x, y) || segDist([x, y], P[0], P[1]) <= 0.2 + r; },
  draw(g, c, P) {
    const [a, b] = P, { q1, q2 } = c.props, top = Math.max(Math.abs(q1), Math.abs(q2), 1e-9), n = Math.max(2, Math.round(dist2(a, b) / 0.9)), col = g.sel ? g.fg : '#ff3b30', at = (t) => { const q = q1 + (q2 - q1) * t; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 0.36, (1.3 * Math.abs(q)) / top, q]; };
    for (let i = 0; i <= n; i++) { const [x, y, h, q] = at(i / n); if (h > 0.12) (q >= 0 ? arrow(g, [x, y - h], [x, y], col, 1) : arrow(g, [x, y], [x, y - h], col, 1)); }
    const p = at(0), q = at(1); g.line(p[0], p[1] - p[2], q[0], q[1] - q[2], col, 1.2);
  },
  label: (c) => (c.props.q1 === c.props.q2 ? fmtQ(c.props.q1, 'N/m') : `${fmtQ(c.props.q1, 'N/m')} … ${fmtQ(c.props.q2, 'N/m')}`),
});
def({
  type: 'moment', name: 'Moment', cat: 'Springs and forces', prefix: 'N', desc: 'A steady turning load on the part it is put on', small: true,
  props: [{ key: 'T', label: 'Moment ↺', unit: 'N·m', def: 5 }],
  ...atPoint(0.9),
  draw(g, c, P) {
    const [x, y] = P[0], r = 0.75, col = g.sel ? g.fg : '#ff3b30', s = c.props.T < 0 ? 1 : -1, ctx = g.ctx, t0 = Math.PI / 2 - s * 2.2, t1 = Math.PI / 2 + s * 2.2 + Math.PI * 0;
    ctx.beginPath(); ctx.arc(x, y, r, t0 + Math.PI, t1 + Math.PI - s * 0.35, s < 0); ctx.strokeStyle = col; ctx.lineWidth = g.lw * 1.7; ctx.stroke();
    const e = t1 + Math.PI, ex = x + Math.cos(e) * r, ey = y + Math.sin(e) * r, d = e + (s * Math.PI) / 2;
    ctx.beginPath(); ctx.moveTo(ex + Math.cos(d) * 0.12, ey + Math.sin(d) * 0.12); for (const k of [2.7, -2.7]) ctx.lineTo(ex + Math.cos(d + k) * 0.45, ey + Math.sin(d + k) * 0.45); ctx.closePath(); ctx.fillStyle = col; ctx.fill();
    g.circle(x, y, 0.13, col, col);
  },
  label: (c) => fmtQ(c.props.T, 'N·m'),
});

/* ================= materials (js/grains.js) ================= */

const MATTER_NAMES = { water: 'Water', oil: 'Oil', honey: 'Honey', sand: 'Sand', gravel: 'Gravel', jelly: 'Jelly' };
const speckle = (g, P, col) => {              // grains, for a material that hasn't begun to move
  const ctx = g.ctx, b = boxAround(P), s = Math.max(0.45, Math.sqrt(((b[2] - b[0]) * (b[3] - b[1])) / 900));
  ctx.beginPath(); let k = 7;
  for (let y = b[1] + s / 2; y < b[3]; y += s) for (let x = b[0] + s / 2; x < b[2]; x += s) { k = (k * 16807) % 2147483647; const u = x + ((k % 97) / 97 - 0.5) * s * 0.8, v = y + ((k % 89) / 89 - 0.5) * s * 0.8; if (inPoly(P, u, v)) { ctx.moveTo(u + 0.07, v); ctx.arc(u, v, 0.07, 0, Math.PI * 2); } }
  ctx.fillStyle = col; ctx.fill();
};
for (const [mat, name, desc] of [
  ['water', 'Water', 'Flows, splashes and carries what is lighter: draw where it is at the start'],
  ['oil', 'Oil', 'Lighter than water and a little thicker: it floats on it'],
  ['honey', 'Honey', 'Thick and heavy: it creeps'],
  ['sand', 'Sand', 'Runs like water, but heaps up'],
  ['gravel', 'Gravel', 'Heavy and rough: it stands steeper than sand'],
  ['jelly', 'Jelly', 'Holds together, wobbles and springs back'],
]) def({
  type: mat, name, cat: 'Materials', prefix: 'Z', desc, drawn: true, fill: mat, pts: [[6, 0], [6, 4], [0, 4]], props: [],
  box: (c, P) => boxAround(P), hit: (c, P, x, y, r) => inPoly(P, x, y) || alongPath([...P, P[0]], x, y, r),
  draw(g, c, P) { const q = cleanOutline(P), col = MATTER[mat].color; outline(g, q, g.sel ? g.fg : g.print ? g.fg : mix(g.fg, col, 0.7), g.print ? null : mix(g.bg, col, MATTER[mat].liquid ? 0.55 : 0.35)); if (!MATTER[mat].liquid) speckle(g, q, g.print ? g.fg : mix(g.fg, col, 0.75)); },
  builds: true, label: (c) => fmtQ(Math.abs(polyArea(cleanOutline(pointsOf(c))).a) * M * M * MATTER[mat].rho, 'kg'),
});
const tapHalf = (c) => Math.max(0.3, c.props.wide / M / 2 + 0.12);      // (half as thick as its pipe is drawn)
def({
  type: 'tap', name: 'Tap', cat: 'Materials', prefix: 'Q', desc: 'Pours water, sand or another material the way it points. Click its handle to open or close it', small: true, turns: true,
  props: [{ key: 'open', label: 'Pouring', type: 'bool', def: true }, { key: 'mat', label: 'Material', type: 'select', options: ['water', 'oil', 'honey', 'sand', 'gravel'], names: MATTER_NAMES, def: 'water' }, { key: 'v', label: 'Speed', unit: 'm/s', def: 1, min: 0.05, max: 10 }, { key: 'wide', label: 'Width', unit: 'm', def: 0.1, min: 0.02, max: 1 }],
  box: (c) => boxAround([[-1.4, -0.9], [0.9, -0.9], [0.9, 0.9], [-1.4, 0.9]].map(([x, y]) => spot(c, x, y))), hit(c, P, x, y, t) { const [a, b] = unspot(c, x, y); return a > -1.4 - t && a < 0.9 + t && b < Math.max(0.8, tapHalf(c)) + t && b > -Math.max(0.8, tapHalf(c) + 0.75) - t; },
  /** Its handle: a click on it opens or closes it. */
  handle(c, x, y, t) { const [a, b] = unspot(c, x, y), w = tapHalf(c); return a > -1.05 - t && a < 0.05 + t && b < -w && b > -w - 0.8 - t; },
  // (the handle along the pipe: open; across it: closed)
  draw(g, c, P) { const ctx = g.ctx, w = tapHalf(c), open = c.props.open, col = MATTER[c.props.mat].color; ctx.save(); ctx.translate(...P[0]); ctx.rotate(((c.rot || 0) * Math.PI) / 180); g.poly([[-1.2, -w], [0.2, -w], [0.2, w], [-1.2, w]], g.fg, true, g.print ? g.bg : mix(g.bg, col, 0.45)); g.line(-0.5, -w, -0.5, -w - 0.35, g.fg); if (open) { g.line(-0.85, -w - 0.35, -0.15, -w - 0.35, g.fg, 1.6); arrow(g, [0.3, 0], [0.95, 0], g.fg, 1); } else { g.line(-0.5, -w - 0.1, -0.5, -w - 0.75, g.fg, 1.6); g.line(0.2, -w, 0.2, w, g.fg, 2.4); } ctx.restore(); },
  label: (c) => MATTER_NAMES[c.props.mat],
});

/* ================= surroundings ================= */

/* Its solid side is below, whichever way it was drawn; once it was turned (props.turned), to the right of the way from its
   first end to its second, so it can be a wall or a ceiling too. */
const groundPoly = (P, turned) => { const [a, b] = turned || P[0][0] <= P[1][0] ? P : [P[1], P[0]], L = dist2(a, b) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L, d = 1.2; return [a, b, [b[0] + nx * d, b[1] + ny * d], [a[0] + nx * d, a[1] + ny * d]]; };
def({
  type: 'ground', name: 'Ground', cat: 'Surroundings', prefix: 'E', desc: 'A floor or a slope: draw it from end to end. Turned, a wall or a ceiling', pts: [[14, 0]], ...LONG,
  props: [{ key: 'mu', label: 'Friction', def: 0.6, min: 0, max: 5 }, BOUNCE(), { key: 'turned', label: 'Turned', type: 'bool', def: false, hidden: true }],
  still: true, body: (c) => { const p = groundPoly(pointsOf(c), c.props.turned); return { x: (p[0][0] + p[2][0]) / 2, y: (p[0][1] + p[2][1]) / 2, m: 1, I: 1, shapes: [{ r: 0, p }] }; },
  box: (c, P) => boxAround(groundPoly(P, c.props.turned)), hit: (c, P, x, y, r) => inPoly(groundPoly(P, c.props.turned), x, y) || segDist([x, y], P[0], P[1]) <= r,
  draw(g, c, P) {
    const p = groundPoly(P, c.props.turned), ctx = g.ctx, L = dist2(p[0], p[1]);
    ctx.save(); ctx.translate(...p[0]); ctx.rotate(Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]));
    ctx.fillStyle = g.tint('Grey', true); ctx.fillRect(0, 0, L, 1.2);
    ctx.beginPath(); ctx.rect(0, 0, L, 1.2); ctx.clip(); ctx.beginPath(); for (let x = 0; x < L + 1.2; x += 0.8) { ctx.moveTo(x, 0); ctx.lineTo(x - 1.2, 1.2); } ctx.strokeStyle = g.soft; ctx.lineWidth = g.lw * 0.7; ctx.stroke();
    ctx.restore(); g.line(p[0][0], p[0][1], p[1][0], p[1][1], g.fg, 1.5);
  },
});
def({
  type: 'pen', name: 'Pen', cat: 'Surroundings', prefix: 'T', desc: 'Draws the path of the spot it is put on', small: true,
  props: [COLOR('Red'), { key: 'keep', label: 'Trail lasts', unit: 's', def: 0, min: 0, tip: '0: for good' }],
  ...atPoint(0.4),
  draw(g, c, P) { const [x, y] = P[0], col = TINTS[c.props.color] || TINTS.Red; g.circle(x, y, 0.3, g.sel ? g.fg : col, g.bg); g.circle(x, y, 0.12, col, col); },
  measures: [
    { key: 'x', label: 'Position x', unit: 'm', get: (el) => pointAt(el.ends[0])[0] }, { key: 'y', label: 'Position y', unit: 'm', get: (el) => pointAt(el.ends[0])[1] },
    { key: 'v', label: 'Speed', unit: 'm/s', get: (el) => Math.hypot(...pointVel(el.ends[0])) },
  ],
});
/* Text, just as in Circuit Lab: its lines and the box they fill, in its own frame, the anchor (the part's place) at the
   corner or edge its justification names. Turned or mirrored, it always reads the right way up. */
let measureCtx = null;
const textW = (t, size = 1) => { measureCtx ||= document.createElement('canvas').getContext('2d'); measureCtx.font = `500 100px ${FONT}`; return (measureCtx.measureText(String(t)).width / 100) * size; };
function textLayout(c) {
  const size = c.props.size || 1, lines = String(c.props.text ?? '').split('\n'), lh = 1.3 * size;
  const W = Math.max(1, ...lines.map((l) => textW(l || ' ', size))), H = lines.length * lh;
  const h = c.props.halign || 'left', v = c.props.valign || 'top';
  const x0 = h === 'left' ? 0 : h === 'center' ? -W / 2 : -W, y0 = v === 'top' ? -0.65 * size : v === 'middle' ? -H / 2 : -H + 0.65 * size;
  return { lines, size, lh, W, H, x0, y0, h };
}
const textFrame = (c, pad = 0.2) => { const L = textLayout(c), s = c.flip ? -1 : 1; return [[L.x0 - pad, L.y0 - pad], [L.x0 + L.W + pad, L.y0 - pad], [L.x0 + L.W + pad, L.y0 + L.H + pad], [L.x0 - pad, L.y0 + L.H + pad]].map(([x, y]) => spot(c, s * x, y)); };
def({
  type: 'text', name: 'Text', cat: 'Surroundings', desc: 'A note on the board: several lines, justified as you like', annotation: true, turns: true, under: true,
  props: [
    { key: 'text', label: 'Text', type: 'multiline', def: 'Note' },
    { key: 'size', label: 'Size', type: 'range', def: 1, min: 0.5, max: 4, step: 0.1 },
    { key: 'halign', label: 'Justify', type: 'select', options: ['left', 'center', 'right'], names: { left: 'Left', center: 'Center', right: 'Right' }, def: 'left' },
    { key: 'valign', label: 'Vertical', type: 'select', options: ['top', 'middle', 'bottom'], names: { top: 'Top', middle: 'Middle', bottom: 'Bottom' }, def: 'top' },
  ],
  box: (c) => boxAround(textFrame(c)), hit: (c, P, x, y, r) => { const q = textFrame(c, 0.2 + r); return inPoly(q, x, y); },
  draw(g, c) {
    const L = textLayout(c), ctx = g.ctx;
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(((c.rot || 0) * Math.PI) / 180); if (c.flip) ctx.scale(-1, 1);
    g.textBlock(L.lines, L.x0 + L.W / 2, L.y0 + L.H / 2, L.W, L.H, L.lh, { size: L.size, align: L.h, color: g.sel ? g.fg : g.muted });
    ctx.restore();
  },
});

/** What a part shows: [name, value] for the parameters and the hover. */
const readout = (c, el, w) => (TYPES[c.type].measures || []).filter((m) => !(el.body?.fixed && m.key !== 'x' && m.key !== 'y')).map((m) => [m.label, fmtQ(m.get(el, w), m.unit)]);

/* Listed after the plain spring, though it is written with the joints. */
{ const all = Object.values(TYPES), t = TYPES.twist, L = all.filter((d) => d !== t); L.splice(L.indexOf(TYPES.spring) + 1, 0, t); for (const d of all) delete TYPES[d.type]; for (const d of L) TYPES[d.type] = d; }
