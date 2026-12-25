'use strict';
// The kinds of scene: mechanics, optics, space, thermodynamics, fields. What the app has to know about each one is here, or added to
// KINDS by the kind's own file (js/space.js, js/thermo.js, js/fields.js). Parts of different kinds don't mix in one scene.
//
// A kind made with labKind() has a world with:
//   t, els (id → { id, c, def, P: its points now, world }), errors, error, moving (does anything change by itself?)
//   advance(T): goes on by up to T seconds and says how far it came;  copyState(world): goes on from where that one was
//   bounds(): what belongs into view besides the parts, or null
//   under(g, look), over(g, look): what is drawn beneath and above the parts;  ready(fine): works out what a picture needs
// `free`: it can be changed at any time, also while it runs (nothing moves on the board but what the world draws).

const KINDS = {
  mechanics: { label: 'Mechanics', say: 'Bars, wheels, springs, water', v: 1, cats: () => CATEGORIES, groups: EXAMPLE_GROUP_LISTS.mechanics, rate: [0.01, 10], rate0: 1, not: 'Those are mechanical parts: they need a mechanics scene' },
  optics: { label: 'Optics', say: 'Lasers, lenses, crystals, solutions', v: 2, code: 'o', cats: () => OPT_CATEGORIES, groups: EXAMPLE_GROUP_LISTS.optics, rate: [0.01, 10], rate0: 1, not: 'Those are optical parts: they need an optics scene' },
};
/** A valid kind. */
const kindKey = (k) => (typeof k === 'string' && Object.hasOwn(KINDS, k) ? k : 'mechanics');
/** The kind of scene a part belongs in; '' for one that goes in any (a text). */
const kindOf = (type) => { const d = TYPES[type]; return !d ? 'mechanics' : d.annotation ? '' : d.kind || (d.optics ? 'optics' : 'mechanics'); };
/** A scene kind of the newer sort. */
const labKind = (key, o) => { KINDS[key] = { v: 3, lab: true, code: key[0], groups: EXAMPLE_GROUP_LISTS[key] ||= [], nudge: 0.5, divs: [1e-3, 2e-3, 5e-3, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 30], time: (t) => fmtTime(t), div: (t) => fmtSI(t, 's'), rateText: (r) => fmtQ(r, '×', 2), settings: () => ({}), snap: (app, x, y) => [Math.round(x * 2) / 2, Math.round(y * 2) / 2], keys: {}, ...o }; };
/** A scene's world in the shape the app expects (js/build.js, buildWorld). */
function buildLab(scene) { const world = new KINDS[scene.kind].World(scene); return { world, els: world.els, joints: [], meets: [], errors: world.errors, loads: [], lab: true }; }

/** What the worlds of the newer kinds have in common. */
class LabWorld {
  constructor(scene) {
    this.scene = scene; this.settings = scene.settings; this.t = 0; this.dyn = []; this.grains = null; this.error = null; this.errors = []; this.els = new Map(); this.version = 0;
    for (const c of scene.components) { const d = TYPES[c.type]; if (d && !d.annotation && d.kind === scene.kind) this.els.set(c.id, { id: c.id, c, def: d, p: c.props, ends: [], P: pointsOf(c), world: this }); }
  }
  *of(...types) { for (const el of this.els.values()) if (types.includes(el.c.type)) yield el; }
  wrong(msg, ...els) { if (!this.errors.some((e) => e.msg === msg)) this.errors.push({ msg, places: els.map((e) => ({ id: e.id, x: e.c.x, y: e.c.y })) }); }
  step(dt) { return this.advance(dt) > 0; }
  advance(T) { this.t += T; return T; }
  copyState(o) { this.t = o.t; }
  energy() { return { ke: 0, pe: 0, el: 0, total: 0 }; }
  get moving() { return true; }
  ready() { return this; }
  bounds() { return null; }
  under() {}
  over() {}
}

/** The world a preview is being drawn of, while it is (what is drawn may depend on its scale). */
LabWorld.drawn = null;

/* A time that may be anything from picoseconds to centuries. */
const DAY = 86400, YEAR = 365.25 * DAY;
function longTime(t, digits = 3) {
  const a = Math.abs(t), n = (v) => String(+v.toPrecision(digits));
  if (a < 60) return fmtSI(t, 's', digits);
  if (a < 3600) return `${n(t / 60)} min`;
  if (a < DAY) return `${n(t / 3600)} h`;
  if (a < YEAR) return `${n(t / DAY)} d`;
  const y = t / YEAR; return `${a < 1e4 * YEAR ? n(y) : (+y.toPrecision(digits)).toExponential().replace('e+', 'e')} yr`;
}
/** A clock for long times: 3 h 05 min, 12 d 4 h, 2.31 yr. */
function longClock(t) {
  if (t < 60) return fmtTime(t);
  const two = (v) => String(Math.floor(v)).padStart(2, '0');
  if (t < 3600) return `${Math.floor(t / 60)}:${two(t % 60)}`;
  if (t < DAY) return `${Math.floor(t / 3600)} h ${two((t % 3600) / 60)} min`;
  if (t < YEAR) return `${Math.floor(t / DAY)} d ${two((t % DAY) / 3600)} h`;
  return t < 1e5 * YEAR ? `${(t / YEAR).toFixed(2)} yr` : longTime(t);
}

/* ================= a small chart on the board ================= */
/** Round numbers from lo to hi, about n of them. */
function chartTicks(lo, hi, n = 4) { const s = niceLen((hi - lo) / n) || 1, out = []; for (let v = Math.ceil(lo / s - 1e-9) * s; v <= hi + s * 1e-6; v += s) out.push(+v.toPrecision(10)); return out; }
/**
 * Draws a chart on a card: b = [x, y, w, h]; X, Y = { lo, hi, name, unit, say } (say: a number → its text). `paint(at, inside)` draws in it: at(x, y) → board,
 * inside: its own box. The card's frame and paper come with it.
 */
function boardChart(g, b, X, Y, paint, title = '') {
  const ctx = g.ctx, [x, y, w, h] = b, u = Math.min(w / 11, h / 7), f = 0.52 * u, L = x + 2.1 * u, T = y + (title ? 1.75 : 1.1) * u, W = w - 2.7 * u, H = y + h - 1.65 * u - T;
  const was = ctx.__l10n; ctx.__l10n = true; ctx.save(); cardFrame(g, x, y, w, h, false);
  const px = (v) => L + ((v - X.lo) / (X.hi - X.lo || 1)) * W, py = (v) => T + H - ((v - Y.lo) / (Y.hi - Y.lo || 1)) * H, num = (v) => { const a = Math.abs(v); return a < 1e-12 ? '0' : a >= 1e5 || a < 1e-3 ? v.toExponential(1).replace('e+', 'e') : String(+v.toPrecision(4)); };
  ctx.lineWidth = g.lw * 0.35; ctx.strokeStyle = g.soft; ctx.globalAlpha = 0.6; ctx.beginPath();
  for (const v of chartTicks(X.lo, X.hi, 4)) { ctx.moveTo(px(v), T); ctx.lineTo(px(v), T + H); } for (const v of chartTicks(Y.lo, Y.hi, 4)) { ctx.moveTo(L, py(v)); ctx.lineTo(L + W, py(v)); } ctx.stroke(); ctx.globalAlpha = 1;
  for (const v of chartTicks(X.lo, X.hi, 4)) g.text((X.say || num)(v), px(v), T + H + 0.48 * u, { size: f, color: g.muted });
  for (const v of chartTicks(Y.lo, Y.hi, 4)) g.text((Y.say || num)(v), L - 0.2 * u, py(v), { size: f, color: g.muted, align: 'right' });
  g.text(X.name, L + W, T + H + 1.12 * u, { size: f, color: g.fg, align: 'right' }); g.text(Y.name, x + 0.35 * u, T - 0.52 * u, { size: f, color: g.fg, align: 'left' });
  if (title) g.text(title, x + w / 2, y + 0.55 * u, { size: f * 1.1, color: g.fg });
  ctx.beginPath(); ctx.rect(L, T, W, H); ctx.strokeStyle = g.muted; ctx.lineWidth = g.lw * 0.6; ctx.stroke();
  ctx.save(); ctx.beginPath(); ctx.rect(L, T, W, H); ctx.clip(); paint((a, c) => [px(a), py(c)], [L, T, W, H], u); ctx.restore(); ctx.restore(); ctx.__l10n = was;
}
/** A line through points of a chart. */
const chartLine = (g, P, col, w = 1, dash = null) => { const c = g.ctx; c.beginPath(); let on = false; for (const p of P) { if (!Number.isFinite(p[0]) || !Number.isFinite(p[1])) { on = false; continue; } if (on) c.lineTo(p[0], p[1]); else c.moveTo(p[0], p[1]); on = true; } c.strokeStyle = col; c.lineWidth = g.lw * w; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]); };
