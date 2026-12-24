'use strict';
// The examples, and the pieces the built-in stickers are made of (MADE). Everything is in grid steps (10 cm), y down.
const MADE = {};
const EXAMPLE_GROUPS = EXAMPLE_GROUP_LISTS.mechanics; EXAMPLE_GROUPS.push('Linkages', 'Gears and belts', 'Springs and dampers', 'Swinging', 'Falling, rolling and sliding', 'Water, sand and shapes', 'Loads on beams');
const OPT_EXAMPLE_GROUPS = EXAMPLE_GROUP_LISTS.optics;                  // (optics: js/optexamples.js)
const EXAMPLES = [];
/** The kind of scene an example is. */
const exKindOf = (e) => e.of || (e.optics ? 'optics' : 'mechanics');

{
  let n = 0;
  const part = (type, x, y, props = {}, more = {}) => ({ id: 'e' + (n++).toString(36), type, x, y, props, ...more });
  const line = (type, x1, y1, x2, y2, props) => part(type, x1, y1, props, { q: [[x2 - x1, y2 - y1]] });
  const bar = (a, b, props) => line('bar', ...a, ...b, props);
  const note = (x, y, text, size = 0.9) => part('text', x, y, { text, size });
  const at = (p, len, deg) => [p[0] + len * Math.cos((deg * Math.PI) / 180), p[1] - len * Math.sin((deg * Math.PI) / 180)];
  /** Where two bars of these lengths, from p and from q, meet: the left (+1) or right (−1) of the way from p to q. */
  const meet = (p, r1, q, r2, side) => { const dx = q[0] - p[0], dy = q[1] - p[1], d = Math.hypot(dx, dy), a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r1 * r1 - a * a)); return [p[0] + (a * dx + side * h * dy) / d, p[1] + (a * dy - side * h * dx) / d]; };
  const add = (group, name, desc, build, { mode, kind, ...more } = {}) => EXAMPLES.push({ group, name, desc, mode, kind, build: () => ({ title: name, components: build(), ...more }) });
  /** An outline from its corners, as the board has them. */
  const poly = (type, P, props, more) => part(type, ...P[0], props || {}, { q: P.slice(1).map(([a, b]) => [a - P[0][0], b - P[0][1]]), ...more });
  const still = (P, color = 'Grey') => poly('shape', P, { fixed: true, color });
  const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
  const tank = (x, y, w, h) => still([[x - 1, y], [x, y], [x, y + h], [x + w, y + h], [x + w, y], [x + w + 1, y], [x + w + 1, y + h + 1], [x - 1, y + h + 1]]);

  /* ---- linkages ---- */
  /* Theo Jansen's leg. side: −1 to the left of the crank, 1 to the right. */
  const leg = (crank, side, color, u = 0.13) => {
    const O = [side * 38 * u, 7.8 * u], s = side, L = (v) => v * u;
    const J = meet(crank, L(50), O, L(41.5), s), K = meet(crank, L(61.9), O, L(39.3), -s);
    const E = meet(J, L(55.8), O, L(40.1), s), F = meet(E, L(39.4), K, L(36.7), s), G = meet(F, L(65.7), K, L(49), s);
    const tri = (a, b, c) => part('plate', ...a, { m: 0.2, color }, { q: [[b[0] - a[0], b[1] - a[1]], [c[0] - a[0], c[1] - a[1]]] }), b = { m: 0.1, color };
    return { G, parts: [bar(crank, J, b), bar(crank, K, b), tri(O, J, E), bar(E, F, b), tri(K, F, G), bar(K, O, b), part('anchor', ...O)] };
  };
  MADE.leg = () => { const c = at([0, 0], 15 * 0.13, 0), l = leg(c, -1, 'Blue'); return [bar([0, 0], c, { m: 0.1, color: 'Orange' }), ...l.parts, part('motor', 0, 0, { rpm: -40 }), part('pen', ...l.G, { color: 'Red' })]; };
  add('Linkages', 'Walking legs', 'Theo Jansen’s linkage: one crank turns, two feet step', () => {
    const c = at([0, 0], 15 * 0.13, 0), a = leg(c, -1, 'Blue'), b = leg(c, 1, 'Teal');
    return [bar([0, 0], c, { m: 0.1, color: 'Orange' }), ...a.parts, ...b.parts, part('motor', 0, 0, { rpm: -40 }), part('pen', ...a.G, { color: 'Red' }), part('pen', ...b.G, { color: 'Purple' })];
  });
  MADE.piston = () => {
    const c = at([0, 0], 2, 50), y = 0, x = c[0] + Math.sqrt(49 - c[1] * c[1]);
    return [line('rail', 4, y, 11, y), part('block', x, y, { w: 0.22, h: 0.26, m: 0.5, hits: false }, { id: 'piston' }), bar([0, 0], c, { m: 0.3, color: 'Orange' }), bar(c, [x, y], { m: 0.3 }), part('motor', 0, 0, { rpm: 90 }, { id: 'crank' })];
  };
  add('Linkages', 'Crank and piston', 'As in an engine: turning becomes to and fro. The graph shows the piston and the motor’s torque', MADE.piston, { scope: { timeDiv: 0.2, traces: [{ id: 'piston', kind: 'x' }, { id: 'crank', kind: 'T' }] } });
  MADE.fourbar = () => {
    const A = at([0, 0], 2, 70), O = [7, 0], B = meet(A, 7, O, 5, 1), m = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], C = [m[0] + 0.5, m[1] - 4];
    return [bar([0, 0], A, { color: 'Orange' }), bar(O, B, { color: 'Green' }), part('plate', ...A, { color: 'Teal' }, { q: [[B[0] - A[0], B[1] - A[1]], [C[0] - A[0], C[1] - A[1]]] }), part('anchor', ...O), part('motor', 0, 0, { rpm: 45 }), part('pen', ...C)];
  };
  add('Linkages', 'Four-bar linkage', 'The pen draws the path of a spot on the middle link. Drag the joints and see it change', MADE.fourbar);
  add('Linkages', 'Quick return', 'As in a shaping machine: slowly one way, quickly back', () => {
    const P = [0, 5], pin = [2, 0], L = Math.hypot(2, 5), end = [P[0] + (9.5 * 2) / L, P[1] - (9.5 * 5) / L], y = -6, x = end[0] + Math.sqrt(25 - (y - end[1]) ** 2);
    return [line('rail', 1, y, 13, y), part('block', x, y, { w: 0.3, h: 0.2, hits: false }, { id: 'ram' }), bar(P, end, { slot: true, color: 'Teal' }), bar([0, 0], pin, { color: 'Orange' }), bar(end, [x, y], {}), part('anchor', ...P), part('motor', 0, 0, { rpm: 40 })];
  }, { scope: { timeDiv: 0.5, traces: [{ id: 'ram', kind: 'x' }] } });
  MADE.yoke = () => [line('rail', -1, 3, 13, 3), bar([2, -3], [2, 3], { slot: true, color: 'Teal' }), bar([2, 3], [9, 3], { color: 'Teal' }, { id: 'rod' }), bar([0, 0], [2, 0], { color: 'Orange' }), part('weld', 2, 3), part('motor', 0, 0, { rpm: 60 })];
  add('Linkages', 'Scotch yoke', 'A pin in a slot: the rod moves in a pure sine', MADE.yoke);
  MADE.straight = () => {
    const Q = [2, 0], P = at(Q, 2, 20), B = meet([0, 0], 8, P, 5, 1), D = meet([0, 0], 8, P, 5, -1), T = [B[0] + D[0] - P[0], B[1] + D[1] - P[1]], g = { m: 0.2 };
    return [bar([0, 0], B, { ...g, color: 'Teal' }), bar([0, 0], D, { ...g, color: 'Teal' }), bar(P, B, g), bar(P, D, g), bar(B, T, g), bar(D, T, g), bar(Q, P, { ...g, color: 'Orange' }), part('anchor', 0, 0), part('motor', ...Q, { mode: 'swing', amp: 45, f: 0.4 }), part('pen', ...T)];
  };
  add('Linkages', 'Straight-line linkage', 'Peaucellier’s: seven bars that turn a circle into an exactly straight line', () => MADE.straight());

  /* ---- gears and belts ---- */
  MADE.gearpair = () => [part('gear', 0, 0, { n: 16, color: 'Orange' }), part('gear', 5.6, 0, { n: 40 }, { rot: 4.5 }), part('motor', 0, 0), part('anchor', 5.6, 0)];
  add('Gears and belts', 'Gear train', 'Each pair changes the speed by its teeth. The middle gear only passes it on', () => [
    part('gear', 0, 0, { n: 12, color: 'Orange' }), part('gear', 4.8, 0, { n: 36 }, { rot: 5, id: 'mid' }), part('gear', 10.4, 0, { n: 20, color: 'Blue' }, { rot: 9, id: 'last' }),
    part('motor', 0, 0, { rpm: 60 }), part('anchor', 4.8, 0), part('anchor', 10.4, 0)], { scope: { timeDiv: 0.5, traces: [{ id: 'mid', kind: 'w' }, { id: 'last', kind: 'w' }] } });
  MADE.planetary = () => {
    const parts = [part('ring', 0, 0, { n: 60, fixed: true }), part('gear', 0, 0, { n: 20, color: 'Orange' })];
    const P = [90, 210, 330].map((a) => at([0, 0], 4, a));
    for (const p of P) parts.push(part('gear', ...p, { n: 20 }, { rot: 9 }));
    parts.push(part('plate', ...P[0], { color: 'Blue' }, { q: [1, 2].map((i) => [P[i][0] - P[0][0], P[i][1] - P[0][1]]), id: 'carrier' }), part('motor', 0, 0, { rpm: 60 }));
    return parts;
  };
  add('Gears and belts', 'Planetary gears', 'The sun turns, the ring is fixed: the carrier goes round at a quarter of the speed', MADE.planetary);
  MADE.belt = () => [line('belt', 0, 0, 8, 0), part('wheel', 0, 0, { r: 0.1, color: 'Orange', hits: false }), part('wheel', 8, 0, { r: 0.3, kind: 'rim', m: 3, hits: false }, { id: 'fly' }), part('motor', 0, 0, { rpm: 180, max: 0.4 }, { id: 'drive' }), part('anchor', 8, 0)];
  add('Gears and belts', 'Belt and flywheel', 'A motor with only so much torque brings a heavy wheel up to speed', MADE.belt, { scope: { timeDiv: 0.5, traces: [{ id: 'fly', kind: 'w' }, { id: 'drive', kind: 'P' }] } });
  add('Gears and belts', 'Cam and follower', 'A wheel turned off its middle lifts the block', () => [
    line('rail', 0, -10, 0, -2), part('block', 0, -5.05, { w: 0.2, h: 0.3, m: 0.5, e: 0, mu: 0 }, { id: 'lift' }), part('wheel', 0, -1, { r: 0.25, color: 'Orange', mu: 0, e: 0 }), part('motor', 0, 0, { rpm: 60 })], { scope: { timeDiv: 0.2, traces: [{ id: 'lift', kind: 'y' }] } });

  /* ---- springs and dampers ---- */
  MADE.hanging = () => [line('spring', 0, 0, 0, 5, { k: 60, c: 0.4 }), part('block', 0, 5, { m: 1, h: 0.2, w: 0.3 }, { id: 'hang' })];
  add('Springs and dampers', 'Mass on a spring', 'The same weight and spring, with no, little and just enough damping', () => {
    const out = [];
    [[0, 'a', 'Orange'], [1.5, 'b', 'Blue'], [2 * Math.sqrt(60), 'c', 'Green']].forEach(([c, id, color], i) => out.push(line('spring', i * 5, 0, i * 5, 5, { k: 60, c: +c.toFixed(2) }), part('block', i * 5, 5, { w: 0.3, h: 0.2, color }, { id })));
    return out;
  }, { scope: { timeDiv: 0.5, traces: ['a', 'b', 'c'].map((id) => ({ id, kind: 'y' })) } });
  MADE.cart = () => [part('block', 5, -3, { w: 1.2, h: 0.2, m: 3, color: 'Blue' }), part('wheel', 1, -2, { r: 0.2, e: 0 }), part('wheel', 9, -2, { r: 0.2, e: 0 }), part('motor', 1, -2, { mount: 'part', rpm: -60, max: 3 }), part('pin', 9, -2)];
  MADE.car = () => {
    const s = { k: 1500, c: 90 }, w = { r: 0.2, m: 1.5, mu: 1, e: 0 };
    return [part('block', 0, -7.5, { w: 1.4, h: 0.36, m: 20, color: 'Blue', mu: 0.4 }, { id: 'body' }), bar([1.5, -5.9], [5, -2], { m: 0.5 }), bar([-1.5, -5.9], [-5, -2], { m: 0.5 }),
      part('wheel', 5, -2, w), part('wheel', -5, -2, w, { id: 'back' }), line('spring', 5, -2, 5.5, -6.5, s), line('spring', -5, -2, -5.5, -6.5, s), part('pin', 5, -2), part('motor', -5, -2, { mount: 'part', rpm: -90, max: 12 })];
  };
  add('Springs and dampers', 'Car over bumps', 'Springs with dampers keep the body level. Take the damping away and see', () => [
    line('ground', -14, 0, 9, 0), line('ground', 9, 0, 12, -1), line('ground', 12, -1, 15, 0), line('ground', 15, 0, 20, 0), line('ground', 20, 0, 23, -1), line('ground', 23, -1, 26, 0), line('ground', 26, 0, 60, 0), ...MADE.car()], { scope: { timeDiv: 0.5, traces: [{ id: 'body', kind: 'y' }, { id: 'back', kind: 'y' }] } });
  add('Springs and dampers', 'Vibration absorber', 'Both blocks are shaken at the rate they like best. The small one on the lower block swings instead of it', () => {
    const row = (y, more) => [line('rail', 3, y, 22, y), line('actuator', -2, y, 4, y, { s: 0.04, f: 1.59 }), part('block', 4, y, { w: 0.12, h: 0.12, m: 0.2, color: 'Grey', hits: false }), line('spring', 4, y, 11, y, { k: 200, c: 0.8 }), part('block', 11, y, { w: 0.3, h: 0.3, m: 2, hits: false, color: more ? 'Green' : 'Red' }, { id: more ? 'calm' : 'wild' }), ...(more ? [line('spring', 11, y, 17, y, { k: 20, c: 0.02 }), part('block', 17, y, { w: 0.16, h: 0.16, m: 0.2, hits: false, color: 'Yellow' })] : [])];
    return [...row(0, false), ...row(5, true)];
  }, { scope: { timeDiv: 1, traces: [{ id: 'wild', kind: 'x' }, { id: 'calm', kind: 'x' }] } });
  add('Springs and dampers', 'Chain of levers', 'Levers on pivots, joined by springs: a push runs along them. Pull on one while it runs', () => {
    const out = [];
    for (let i = 0; i < 7; i++) { const x = i * 4; out.push(bar([x, -4], [x, 3], { m: 0.6, color: ['Blue', 'Teal', 'Green', 'Yellow', 'Orange', 'Red', 'Purple'][i] }), part('anchor', x, 0), part('wheel', x, 3, { r: 0.08, m: 0.6, hits: false })); if (i) out.push(line('spring', x - 4, -4, x, -4, { k: 40, c: 0.3 })); }
    out.push(part('motor', 0, 0, { mode: 'swing', amp: 18, f: 0.8 }));
    return out.filter((c) => !(c.type === 'anchor' && c.x === 0));
  });

  /* ---- swinging ---- */
  MADE.pendulum = () => { const b = at([0, 0], 8, -40); return [bar([0, 0], b, { m: 0.05 }), part('wheel', ...b, { r: 0.08, color: 'Orange', hits: false }, { id: 'bob' }), part('anchor', 0, 0)]; };
  add('Swinging', 'Pendulum', 'Height turns into speed and back: the energy stays the same', MADE.pendulum, { scope: { timeDiv: 0.5, traces: ['total', 'ke', 'pe'].map((kind) => ({ id: '_world', kind })) } });
  add('Swinging', 'Double pendulum', 'Two bars, and nobody can tell where they will be: the smallest change alters everything', () => {
    const a = at([0, 0], 5, 35), b = at(a, 5, 80);
    return [bar([0, 0], a, { color: 'Blue' }), bar(a, b, { color: 'Orange' }), part('anchor', 0, 0), part('pen', ...b, { keep: 4 })];
  });
  add('Swinging', 'Pendulum wave', 'Twelve pendulums that swing 16 to 27 times in half a minute: they part, and meet again', () => {
    const out = [], col = Object.keys(TINTS);
    for (let i = 0; i < 12; i++) { const T = 30 / (16 + i), L = (9.81 * (T / (2 * Math.PI)) ** 2) / 0.1, o = [i * 1.3, 0], b = at(o, L, -65); out.push(bar(o, b, { m: 0.001, color: 'Grey' }), part('anchor', ...o), part('wheel', ...b, { r: 0.03, m: 1, hits: false, color: col[i % col.length] })); }
    return out;
  });
  add('Swinging', 'Newton’s cradle', 'The blow runs through the row: only the last ball swings out', () => {
    const out = [];
    for (let i = 0; i < 5; i++) { const x = i * 2.002, b = i ? [x, 9] : at([0, 0], 9, -140); out.push(bar([x, 0], b, { m: 0.001 }), part('wheel', ...b, { r: 0.1, e: 1, mu: 0 }), part('anchor', x, 0)); }
    return out;
  });

  /* ---- falling, rolling, sliding ---- */
  add('Falling, rolling and sliding', 'Race down a slope', 'A block without friction, a disc and a hoop: which wins, and why?', () => {
    const out = [], deg = 18, k = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180);
    [['block', { w: 0.24, h: 0.24, mu: 0, e: 0 }, 'Orange'], ['wheel', { r: 0.12, e: 0 }, 'Blue'], ['wheel', { r: 0.12, kind: 'rim', e: 0 }, 'Green']].forEach(([type, p, color], i) => {
      const y = i * 5, x0 = 2, h = 1.2;
      out.push(line('ground', 0, y, 24 * k, y + 24 * s, { mu: 1, e: 0 }), part(type, x0 * k + h * s, y + x0 * s - h * k, { ...p, color }, { rot: type === 'block' ? deg : 0, id: 'r' + i }));
    });
    return out;
  }, { scope: { timeDiv: 0.2, traces: [0, 1, 2].map((i) => ({ id: 'r' + i, kind: 'v' })) } });
  add('Falling, rolling and sliding', 'Tower and wrecking ball', 'Press Run, and stand back', () => {
    const out = [line('ground', -10, 0, 30, 0)];
    for (let i = 0; i < 6; i++) out.push(part('block', 12, -1 - i * 2, { w: 0.4, h: 0.2, color: ['Orange', 'Yellow'][i % 2] }), part('block', 16.5, -1 - i * 2, { w: 0.4, h: 0.2, color: ['Orange', 'Yellow'][i % 2] }));
    const top = [4, -16], b = at(top, 13, 190);
    return [...out, line('rope', ...top, ...b), part('wheel', ...b, { r: 0.18, m: 8, color: 'Grey' })];
  });
  MADE.atwood = () => [part('rope', -3, 6, { over: 1 }, { q: [[3, -8], [6, 0]] }), part('block', -3, 6, { w: 0.24, h: 0.24, m: 1, color: 'Blue' }, { id: 'light' }), part('block', 3, 6, { w: 0.3, h: 0.3, m: 1.2, color: 'Red' })];
  add('Falling, rolling and sliding', 'Pulley block', 'Two ropes’ worth of pull: a weight of 1 kg holds nearly 2 kg', () => [
    part('rope', 0, 0, { over: 2 }, { q: [[1.5, 6], [3, -1], [3, 9]], id: 'rope' }), part('block', 1.5, 6, { w: 0.3, h: 0.3, m: 1.9, color: 'Red' }), part('block', 3, 9, { w: 0.24, h: 0.24, m: 1, color: 'Blue' })], { scope: { timeDiv: 0.2, traces: [{ id: 'rope', kind: 'F' }] } });
  add('Falling, rolling and sliding', 'See-saw launch', 'A heavy block lands on one end; the ball on the other takes off', () => {
    const a = [-5.8, -0.36], b = [5.8, -3.64], q = [0, -2];
    return [line('ground', -12, 0, 12, 0, { e: 0 }), bar(a, b, { hits: true, e: 0, color: 'Teal', m: 1 }), part('anchor', ...q), part('wheel', -5, -1.22, { r: 0.05, m: 0.3, color: 'Red', e: 0 }, { id: 'ball' }), part('block', 5, -11, { w: 0.2, h: 0.2, m: 6, e: 0, color: 'Grey' })];
  }, { scope: { timeDiv: 0.2, traces: [{ id: 'ball', kind: 'y' }] } });

  /* ---- water, sand and shapes ---- */
  add('Water, sand and shapes', 'Water wheel', 'Water runs over the top and falls on the boards: its weight turns the wheel', () => {
    // A drum with straight boards on it, ten of them, and a spoked wheel at its side.
    const P = [], n = 10;
    for (let i = 0; i < n; i++) { const a = (i * 360) / n, h = 0.22, R = (r, s) => at([0, 0], Math.hypot(r, h), a + (s * Math.atan2(h, r) * 180) / Math.PI); P.push(R(2.7, -1), R(4.5, -1), R(4.5, 1), R(2.7, 1)); }
    return [poly('shape', P, { color: 'Orange', m: 1.5, mu: 0.2, e: 0 }, { id: 'wheel' }), part('wheel', 0, 0, { r: 0.27, kind: 'rim', m: 0.5, hits: false, color: 'Yellow' }), part('anchor', 0, 0), part('weld', 1.5, 0),
      part('tap', -6.4, -6.9, { v: 0.7, wide: 0.12 }), still([[-6.4, -6], [-0.4, -5.3], [-0.4, -4.95], [-6.4, -5.5]]), tank(-8, 5.4, 16, 2.6)];
  }, { scope: { timeDiv: 0.5, traces: [{ id: 'wheel', kind: 'w' }] } });
  add('Water, sand and shapes', 'What floats?', 'All in the same water: the weight for its size decides, and a hollow boat carries a load', () => [
    tank(0, -2, 22, 8), poly('water', rect(0, 0, 22, 6)),
    part('block', 3, -3, { w: 0.3, h: 0.3, m: 0.27, color: 'Yellow' }), part('block', 7, -3, { w: 0.3, h: 0.3, m: 0.63, color: 'Orange' }), part('block', 10.5, -3, { w: 0.24, h: 0.24, m: 1.2, color: 'Red' }),
    poly('shape', [[13, -3], [13.5, -3], [14.3, -1.2], [19.7, -1.2], [20.5, -3], [21, -3], [20, -0.7], [14, -0.7]], { color: 'Blue', m: 0.35, mu: 0.6, e: 0 }), part('block', 17, -2.2, { w: 0.24, h: 0.2, m: 0.4, color: 'Purple', mu: 0.6, e: 0 })]);
  add('Water, sand and shapes', 'Hourglass', 'Sand runs through the neck and heaps up below', () => [
    still([[-6, -9], [-5, -9], [-5, -5.5], [-0.75, -0.6], [-0.75, 0.6], [-5, 5.5], [-5, 9], [-6, 9]]), still([[6, -9], [6, 9], [5, 9], [5, 5.5], [0.75, 0.6], [0.75, -0.6], [5, -5.5], [5, -9]]), line('ground', -7, 9, 7, 9),
    poly('sand', [[-4.8, -8], [4.8, -8], [4.8, -5.6], [0.7, -0.9], [-0.7, -0.9], [-4.8, -5.6]])]);
  add('Water, sand and shapes', 'Oil, water and honey', 'Poured in the wrong order, they sort themselves out', () => [
    tank(0, -6, 12, 8), poly('oil', rect(0, 0, 12, 2)), poly('water', rect(0, -2, 12, 2)), poly('honey', rect(0, -4, 12, 2))]);
  add('Water, sand and shapes', 'Jelly on a slope', 'It slides, wobbles, holds together and springs back', () => [
    still([[0, -4], [7, 1], [9, 1.6], [9, 4], [14, 4], [14, 6.5], [28, 6.5], [28, 8], [0, 8]]), poly('jelly', rect(1.2, -8.2, 4, 4)), part('wheel', 3, -11, { r: 0.12, m: 0.8, color: 'Blue' })]);
  add('Water, sand and shapes', 'Marble run', 'Slopes drawn by hand. Draw some more, and let more marbles go', () => [
    still([[-10, -9], [-9, -9.4], [-2, -7.2], [1, -7], [1, -6.5], [-2.4, -6.6], [-10, -8.3]]), still([[7, -6.4], [7, -5.4], [4, -4.2], [-2, -2.4], [-6, -2.2], [-6, -2.8], [-2.4, -3], [3.4, -5]]), still([[-10, -2.6], [-9.3, -2.6], [-8.6, 0], [-5, 1.6], [2, 2], [2, 2.6], [-5.4, 2.3], [-9.4, 0.6]]),
    poly('shape', [[4, 5.4], [4.4, 5.4], [4.8, 8], [8.8, 8], [9.2, 5.4], [9.6, 5.4], [9.1, 8.6], [4.5, 8.6]], { color: 'Orange', m: 1, e: 0.1 }), line('ground', -11, 8.6, 13, 8.6),
    ...[-9.2, -8.2, -7.2].map((x, i) => part('wheel', x + 0.9, -10.4 + i * 0.3, { r: 0.045, m: 0.1, e: 0.4, color: ['Red', 'Blue', 'Green'][i] }))]);

  /* ---- loads on beams ---- */
  const M_ = 'Loads on beams', beam = (x1, x2, props) => bar([x1, 0], [x2, 0], { color: 'Blue', hits: true, e: 0, ...props });
  add(M_, 'Plank on two supports', 'Masses and a force on it: what do the supports hold, and where does it bend the most?', () => [
    beam(0, 20), part('anchor', 0, 0), part('roller', 20, 0), part('block', 5, -1.36, { w: 0.24, h: 0.2, m: 2 }), part('block', 14, -1.86, { w: 0.3, h: 0.3, m: 5, color: 'Red' }), line('force', 9.5, 0, 9.5, 3, { F: 25 })], { mode: 'loads', kind: 'M' });
  add(M_, 'Shelf on a wall', 'Built in at one end: the wall takes the whole moment', () => [
    beam(0, 12), part('clamp', 0, 0), line('spread', 2, 0, 12, 0, { q1: 30, q2: 30 }), part('block', 11, -1.36, { w: 0.2, h: 0.2, m: 1.5 })], { mode: 'loads', kind: 'M' });
  add(M_, 'Triangle load and overhang', 'Like snow against a wall. Past the support, the bar bends the other way', () => [
    beam(0, 20), part('anchor', 0, 0), part('roller', 15, 0), line('spread', 0, 0, 15, 0, { q1: 60, q2: 0 }), line('force', 20, 0, 20, 3, { F: 15 }), part('moment', 7.5, 0, { T: 4 })], { mode: 'loads', kind: 'V' });
  add(M_, 'Beam on three supports', 'Here the sums aren’t enough: how stiff the bar is decides what each support holds', () => [
    beam(0, 24), part('anchor', 0, 0), part('roller', 12, 0), part('roller', 24, 0), line('spread', 0, 0, 24, 0, { q1: 20, q2: 20 }), line('force', 18, 0, 18, 3, { F: 30 })], { mode: 'loads', kind: 'M' });
  add(M_, 'Two beams with a hinge', 'No moment passes the hinge: one hangs on the other', () => [
    beam(0, 10), beam(10, 22, { color: 'Teal' }), part('clamp', 0, 0), part('roller', 22, 0), line('force', 16, 0, 16, 3, { F: 40 })], { mode: 'loads', kind: 'M' });
  add(M_, 'Roof truss', 'Bars joined in triangles are only pulled (blue) or pressed (red)', () => {
    const a = [0, 0], b = [7, 0], c = [14, 0], d = [21, 0], e = [5.25, -4], f = [10.5, -8], g = [15.75, -4], P = [[a, b], [b, c], [c, d], [a, e], [e, f], [f, g], [g, d], [e, b], [b, f], [f, c], [c, g]];
    return [...P.map(([p, q], i) => bar(p, q, { color: i < 3 ? 'Blue' : i < 7 ? 'Orange' : 'Teal', m: 0.2 })), part('anchor', ...a), part('roller', ...d), ...[e, f, g].map((p) => line('force', p[0], p[1], p[0], p[1] + 2.5, { F: 40 }))];
  }, { mode: 'loads', kind: 'N' });
}
