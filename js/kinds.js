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
  wrong(msg, ...els) { this.errors.push({ msg, places: els.map((e) => ({ id: e.id, x: e.c.x, y: e.c.y })) }); }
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
