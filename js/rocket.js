'use strict';
// Rockets, made of parts that stand anywhere: what the parts are, which of them are joined, which tanks share their fuel, the order of the stages, what it all
// weighs and pushes, what the air does to it, and how it is drawn. js/space.js flies them, js/flight.js and js/flightdeck.js show them, js/workshop.js builds them.
//
// A design is one text: "v2; capsule 0 12.4 w=3.7; tank 0 7 w=3.7 h=8; engine 0 2 kind=kero n=9 ! 3 / 1 2": each part with the place of its middle in metres (y up),
// how it is turned (r=90) and mirrored (flip), its values; after "!" the stages, first to last, by the parts' numbers (from 0). Older designs, one stack from the
// top down ("cone d=3.7; tank d=3.7 f=90; …"), are read too, and turned into the new kind.
// In a craft everything is in metres, kilograms and newtons, in the drawing's own axes; `th` (the world's) is the angle of the drawing's "up".

const Rocketry = (() => {
  const G0 = 9.80665, RAD = Math.PI / 180;
  /* engine: name, thrust at the ground and in space (kN), specific impulse at the ground and in space (s), mass (t), width and length (m), its fuels' density (t/m³) */
  const ENGINES = {
    kero: ['Kerosene engine', 845, 914, 282, 311, 0.47, 0.95, 1.6, 1.03], kerovac: ['Kerosene engine for space', 280, 981, 100, 348, 0.55, 2.4, 3.2, 1.03], giant: ['Giant kerosene engine', 6770, 7770, 263, 304, 8.4, 3.4, 5.6, 1.03],
    hydro: ['Hydrogen engine for space', 486, 1033, 200, 421, 1.8, 2, 3.2, 0.36], hydrobig: ['Large hydrogen engine', 1860, 2279, 366, 452, 3.5, 2.3, 4, 0.36],
    methane: ['Methane engine', 2260, 2420, 327, 350, 1.6, 1.3, 3.1, 0.83], methvac: ['Methane engine for space', 1100, 2530, 150, 375, 1.9, 2.4, 4.4, 0.83], spike: ['Aerospike engine', 909, 1184, 339, 436, 3.4, 3.2, 1.7, 0.36], nuclear: ['Nuclear engine for space', 60, 334, 150, 825, 8.5, 2.6, 6.2, 0.07],
    small: ['Small engine', 21, 25, 303, 330, 0.035, 0.3, 0.6, 1.0], smallvac: ['Small engine for space', 8, 25.8, 105, 343, 0.04, 0.75, 1, 1.0], lander: ['Lander engine', 12, 45, 85, 311, 0.18, 1.4, 1.8, 1.15],
    ion: ['Ion engine', 0, 2, 100, 3500, 0.25, 0.9, 0.55, 1.6],
  };
  const pick = (key, label, names, def) => ({ key, label, type: 'select', options: Object.keys(names), names, def }), num = (key, label, unit, def, min, max, o = {}) => ({ key, label, unit, def, min, max, ...o });
  const engineNames = Object.fromEntries(Object.entries(ENGINES).map(([k, v]) => [k, v[0]]));
  const SKINS = { white: 'White', orange: 'Orange foam', steel: 'Bare steel', black: 'Black', checks: 'Checkered', stripes: 'Striped' }, LOADS = { sat: 'Satellite', scope: 'Telescope', rover: 'Rover', module: 'Station module' };
  const NOSES = { ogive: 'Pointed arch', cone: 'Cone', round: 'Round', slant: 'Slanted' }, SHELLS = { ogive: 'Pointed arch', cone: 'Cone', round: 'Round', box: 'Blunt' };
  const area = (w) => (Math.PI * w * w) / 4, cube = (p, w0) => (p.w / w0) ** 2.6;
  /** How wide so many bells side by side are, in bells. */
  const bunch = (n) => (n <= 1 ? 1 : n === 2 ? 2.05 : n <= 4 ? 2.1 : n <= 7 ? 3 : n <= 9 ? 3.2 : 1.12 * Math.sqrt(n) + 0.2);
  const M = num('m', 'Mass', 't', 0, 0, 1000, { tip: '0: what suits its size' });

  /* A kind of part. w, h: its size at first (m); lock: it keeps its shape when it is resized; side: it goes on another one's side (drawn as one on the right side);
     props: its values; mass (t, empty); hull: its outline; edges: which of the hull's edges others can be joined to; hold: the speed it lands with unharmed (m/s);
     heat: how much heat it bears (W/m²). */
  const box = (p) => [[-p.w / 2, -p.h / 2], [p.w / 2, -p.h / 2], [p.w / 2, p.h / 2], [-p.w / 2, p.h / 2]];      // (its edges: 0 bottom, 1 right, 2 top, 3 left)
  const nose = (w, h, shape, y0 = -h / 2) => { const W = w / 2, at = (x, y) => [x * W, y0 + y * h]; if (shape === 'cone') return [at(-1, 0), at(1, 0), at(0.12, 1), at(-0.12, 1)]; if (shape === 'slant') return [at(-1, 0), at(1, 0), at(0.75, 0.42), at(0.3, 0.75), at(-0.75, 1), at(-1, 0.96)]; const R = shape === 'round' ? [[0.97, 0.25], [0.87, 0.5], [0.66, 0.75], [0.35, 0.94], [0, 1]] : [[0.95, 0.25], [0.8, 0.5], [0.55, 0.75], [0.2, 0.95], [0, 1]]; return [at(-1, 0), at(1, 0), ...R.map(([x, y]) => at(x, y)), ...R.slice(0, -1).reverse().map(([x, y]) => at(-x, y))]; };
  const KINDS_ = {
    capsule: { name: 'Crew capsule', desc: 'Where the crew sits: it controls the rocket, and turns by itself, also without an engine', w: 3.7, h: 3.33, lock: true, props: [M], mass: (p) => p.m || 6 * cube(p, 3.7), hull: (p) => [[-p.w / 2, -p.h / 2], [p.w / 2, -p.h / 2], [p.w * 0.2, p.h / 2], [-p.w * 0.2, p.h / 2]], edges: [0, 1, 2, 3], hold: 8, ctrl: true, wheel: 9 },
    control: { name: 'Control module', desc: 'Controls a rocket without a crew: small and light', w: 1.6, h: 0.6, props: [], mass: (p) => 0.05 + 0.06 * p.w * p.w * (p.h / 0.6), edges: [0, 1, 2, 3], hold: 8, ctrl: true, wheel: 4 },
    chute: { name: 'Parachute', desc: 'Opens low in the air and lets things down gently', w: 1.25, h: 0.7, lock: true, props: [], mass: (p) => 0.24 * p.w * p.w, edges: [0], hold: 12 },
    schute: { name: 'Side parachute', desc: 'A parachute for the side of a tank: put one on each side', side: true, w: 0.5, h: 1.4, lock: true, props: [], mass: (p) => 1.1 * p.w * p.w, edges: [3], hold: 12 },
    shield: { name: 'Heat shield', desc: 'Goes beneath a capsule and takes the heat of coming back, when it goes first', w: 3.7, h: 0.3, props: [], mass: (p) => 0.055 * p.w * p.w, edges: [0, 2], hold: 10, heat: 1.5e7 },
    sep: { name: 'Stage separator', desc: 'Lets go of what is above it: put it between two stages', w: 3.7, h: 0.35, props: [], mass: (p) => 0.015 * p.w * p.w, edges: [0, 2], hold: 8 },
    ssep: { name: 'Side separator', desc: 'Holds a booster at the side, and lets it go', w: 0.35, h: 1.6, props: [], mass: (p) => 0.06 * p.h, edges: [1, 3], hold: 8 },
    tank: { name: 'Fuel tank', desc: 'Holds the fuel. Tanks that touch share it; from others it can be pumped over', w: 3.7, h: 6, props: [num('fill', 'Filled', '%', 100, 0, 100), pick('skin', 'Finish', SKINS, 'white')], edges: [0, 1, 2, 3], hold: 6 },
    engine: { name: 'Engine', desc: 'Pushes. It burns what is in the tank it is fixed to. The ones for space have large bells and are weak at the ground', lock: true, props: [pick('kind', 'Which', engineNames, 'kero'), num('n', 'How many', '', 1, 1, 40, { type: 'int' })], size: (p) => { const E = ENGINES[p.kind]; return [E[6] * bunch(p.n), E[7]]; }, mass: (p) => p.n * ENGINES[p.kind][5] * thrustScale(p), edges: [2, 0], hold: 7, heat: 1.6e6 },
    srb: { name: 'Solid booster', desc: 'Once lit, it burns until it is empty: strong and simple', w: 2.5, h: 20, props: [num('t', 'Burns for', 's', 110, 5, 600), pick('skin', 'Finish', SKINS, 'white')], mass: (p) => srbFuel(p) * 0.13, edges: [1, 2, 3], hold: 6, heat: 1.2e6 },
    cone: { name: 'Nose cone', desc: 'Cuts through the air: much less resistance than a flat top', w: 3.7, h: 5, props: [pick('shape', 'Shape', NOSES, 'ogive')], mass: (p) => 0.018 * p.w * (p.w + p.h), hull: (p) => nose(p.w, p.h, p.shape), edges: [0], hold: 6, heat: 1.3e6 },
    adapter: { name: 'Adapter', desc: 'Joins a wide part to a narrow one', w: 5, h: 1.6, props: [num('t', 'Width above', 'm', 3.7, 0.1, 30)], mass: (p) => 0.012 * (p.w + p.t) * p.h, hull: (p) => [[-p.w / 2, -p.h / 2], [p.w / 2, -p.h / 2], [p.t / 2, p.h / 2], [-p.t / 2, p.h / 2]], edges: [0, 1, 2, 3], hold: 7 },
    fins: { name: 'Fin', desc: 'Keeps the nose in front in the air. At the bottom, one on each side', side: true, w: 1.9, h: 3.6, props: [], mass: (p) => 0.05 * p.w * p.h, hull: (p) => [[-p.w / 2, -p.h * 0.36], [p.w / 2, -p.h / 2], [p.w / 2, -p.h * 0.22], [-p.w / 2, p.h / 2]], edges: [3], hold: 7, lift: 1.1 },
    grid: { name: 'Grid fin', desc: 'Keeps a stage upright and slows it down as it falls back through the air', side: true, w: 1.5, h: 1.1, props: [], mass: (p) => 0.18 * p.w * p.h, edges: [3], hold: 7, lift: 1.6, heat: 1.6e6 },
    legs: { name: 'Landing leg', desc: 'To stand on. Folded in until it is let out', side: true, w: 0.45, h: 3.4, props: [num('keep', 'Fuel kept for landing', '%', 0, 0, 60, { tip: 'A stage without a pilot that keeps some fuel comes down by itself after it has separated' })], mass: (p) => 0.055 * p.h, edges: [3], hold: 13, heat: 1.6e6 },
    wheel: { name: 'Wheel', desc: 'Drives on the ground: A and D, once it stands', w: 0.9, h: 1.1, lock: true, props: [], mass: (p) => 0.05 * p.w * p.w, hull: (p) => { const r = p.w / 2, out = []; for (let i = 0; i < 7; i++) { const a = Math.PI + (i * Math.PI) / 6; out.push([r * Math.cos(a), -p.h / 2 + r + r * Math.sin(a)]); } return [...out, [r * 0.5, p.h / 2], [-r * 0.5, p.h / 2]]; }, edges: [7, 6, 8], hold: 14 },
    fairing: { name: 'Fairing', desc: 'Covers what is inside it in the air. As a stage its halves fall off', w: 4.4, h: 9, props: [pick('shape', 'Shape', SHELLS, 'ogive')], mass: (p) => 0.012 * Math.PI * p.w * p.h, hull: (p) => shellHull(p), edges: [0], hold: 6, heat: 1.3e6 },
    truss: { name: 'Lattice', desc: 'A light frame that keeps two parts apart', w: 2, h: 4, props: [], mass: (p) => 0.02 * p.w * p.h, edges: [0, 1, 2, 3], hold: 8 },
    dock: { name: 'Docking port', desc: 'Two of them, held face to face and slowly, join two rockets into one; and let go again', w: 1.3, h: 0.4, lock: true, props: [], mass: (p) => 0.1 * p.w * p.w, hull: (p) => [[-p.w / 2, -p.h / 2], [p.w / 2, -p.h / 2], [p.w * 0.4, p.h / 2], [-p.w * 0.4, p.h / 2]], edges: [0], face: 2, hold: 10 },
    rcs: { name: 'Steering jets', desc: 'Small jets at the side: they turn it, and push it gently any way (I, J, K, L) to dock', side: true, w: 0.35, h: 0.7, lock: true, props: [], mass: (p) => 0.12 * p.h, edges: [3], hold: 8 },
    solar: { name: 'Solar panel', desc: 'Folded in at the side until it is let out in space', side: true, w: 6, h: 1.8, props: [], mass: (p) => 0.012 * p.w * p.h, edges: [3], hold: 6, heat: 2e5 },
    sat: { name: 'Payload', desc: 'What is to be brought up: a satellite, a rover, a lander', w: 3, h: 2.6, props: [M, pick('kind', 'Which', LOADS, 'sat')], mass: (p) => p.m || 0.18 * area(p.w) * p.h, edges: [0, 1, 2, 3], hold: 7 },
    half: { name: 'Half a fairing', w: 4, h: 9, hidden: true, props: [pick('shape', 'Shape', SHELLS, 'ogive')], mass: (p) => 0.006 * Math.PI * p.w * 2 * p.h, hull: (p) => shellHull({ ...p, w: p.w * 2 }).filter(([x]) => x > -1e-9).concat([[0, p.h / 2 - 0.02 * p.h], [0, -p.h / 2]]).map(([x, y]) => [x - p.w / 2, y]).filter(([x, y], i, L) => !L.slice(0, i).some(([a, b]) => Math.hypot(a - x, b - y) < 1e-6)), edges: [], hold: 8 },
  };
  const ITEMS = KINDS_;
  /** A fairing: straight walls, and a nose of its shape over them. */
  const shellHull = (p) => { const n = Math.min(p.h * 0.75, p.w * (p.shape === 'round' ? 0.5 : p.shape === 'box' ? 0.18 : 1.15)), y1 = p.h / 2 - n, W = p.w / 2; return p.shape === 'box' ? [[-W, -p.h / 2], [W, -p.h / 2], [W, y1], [W * 0.7, p.h / 2], [-W * 0.7, p.h / 2], [-W, y1]] : [[-W, -p.h / 2], [W, -p.h / 2], ...nose(p.w, n, p.shape, y1).slice(1), [-W, y1]]; };
  /** How much stronger an engine is than its kind, being larger. */
  const thrustScale = (p) => (p.h / ENGINES[p.kind][7]) ** 2;
  const srbFuel = (p) => area(p.w) * Math.max(0.1, p.h - 0.7 * p.w) * 1.6;
  const SIZE = { min: 0.1, max: 60 }, MOST = 160;

  /* ================= a design: its text ================= */
  const fresh = (k, o = {}) => { const T = ITEMS[k], p = { k, x: 0, y: 0, r: 0, flip: false }; for (const q of T.props) p[q.key] = q.def; Object.assign(p, o); if (T.size) { const [w, h] = T.size(p), s = (o.h || h) / h; p.w = w * s; p.h = h * s; } else { p.w = o.w ?? T.w; p.h = o.h ?? (T.lock ? (T.h * p.w) / T.w : T.h); } return p; };
  /** Text -> { parts, stages: [[numbers], …] or null (as suggested) }. Never more than data; what makes no sense is left out. */
  function read(text) {
    const s = String(text || ''); if (!/^\s*v2\b/.test(s)) return fromStack(readStack(s));
    const [body, order] = s.split('!'), parts = [], map = []; let i = -1;
    for (const one of body.split(/[;\n]/).slice(1)) {
      const w = one.trim().split(/\s+/); if (!w[0]) continue; i++; const T = Object.hasOwn(ITEMS, w[0]) && !ITEMS[w[0]].hidden ? ITEMS[w[0]] : null, x = +w[1], y = +w[2]; if (!T || !Number.isFinite(x) || !Number.isFinite(y) || parts.length >= MOST) continue;
      const o = { x: clamp(x, -500, 500), y: clamp(y, -500, 1000) };
      for (const q of w.slice(3)) { if (q === 'flip') { o.flip = true; continue; } const [key, v] = q.split('='), P = T.props.find((a) => a.key === key); if (v === undefined) continue; if (key === 'r' && Number.isFinite(+v)) o.r = ((+v % 360) + 360) % 360; else if ((key === 'w' || key === 'h') && +v > 0) o[key] = clamp(+v, 0.02, 200); else if (P?.type === 'select') { if (P.options.includes(v)) o[key] = v; } else if (P && Number.isFinite(+v)) o[key] = clamp(P.type === 'int' ? Math.round(+v) : +v, P.min, P.max); }
      map[i] = parts.length; parts.push(fresh(w[0], o));
    }
    const stages = order === undefined ? null : order.split('/').slice(0, 60).map((g) => [...new Set(g.trim().split(/[\s,]+/).filter(Boolean).map((n) => map[+n]).filter((n) => n !== undefined))]);
    return { parts, stages };
  }
  const n4 = (v) => +(+v).toFixed(4);
  function write(d) {
    const one = (p) => { const T = ITEMS[p.k]; return [p.k, n4(p.x), n4(p.y), ...(p.r ? [`r=${n4(p.r)}`] : []), ...(p.flip ? ['flip'] : []), ...(T.size ? [`h=${n4(p.h)}`] : [`w=${n4(p.w)}`, ...(T.lock ? [] : [`h=${n4(p.h)}`])]), ...T.props.filter((q) => p[q.key] !== q.def).map((q) => `${q.key}=${typeof p[q.key] === 'number' ? +p[q.key].toPrecision(6) : p[q.key]}`)].join(' '); };
    return `v2; ${d.parts.map(one).join('; ')}${d.stages ? ` ! ${d.stages.map((g) => g.join(' ')).join(' / ')}` : ''}`;
  }

  /* ---------- older designs: one stack, from the top down ---------- */
  const OLD = { chute: { A: 1000 }, cone: { d: 3.7 }, capsule: { d: 3.7, m: 6 }, sat: { m: 5, d: 3, kind: 'sat' }, probe: { d: 1.6 }, fairing: { d: 4 }, solar: {}, rcs: {}, grid: {}, adapter: { d: 5, t: 3.7 }, truss: { d: 2, l: 4 }, shield: { d: 3.7 }, sep: {}, tank: { d: 3.7, f: 100, skin: 'white' }, engine: { kind: 'kero', n: 1 }, boost: { n: 2, kind: 'solid', d: 2.5, f: 150, s: 120 }, fins: {}, legs: { keep: 0 } };
  function readStack(text) {
    const out = []; for (const one of text.split(/[;\n]/)) { const w = one.trim().split(/\s+/); if (!Object.hasOwn(OLD, w[0]) || out.length >= 40) continue; const it = { k: w[0], ...OLD[w[0]] }; for (const q of w.slice(1)) { const [k, v] = q.split('='); if (!(k in it) || v === undefined) continue; if (typeof it[k] === 'number') { if (Number.isFinite(+v)) it[k] = clamp(+v, 0, 1e4); } else if ((k === 'skin' && v in SKINS) || (it.k === 'engine' && v in ENGINES) || (it.k === 'sat' && v in LOADS) || (it.k === 'boost' && ['solid', 'liquid'].includes(v))) it[k] = v; } out.push(it); } return out;
  }
  function fromStack(L) {
    const flat = new Set(['fins', 'legs', 'boost', 'rcs', 'solar', 'grid']), inside = new Set(['sat', 'probe', 'solar', 'rcs', 'truss', 'adapter', 'capsule']), parts = []; if (!L.length) return { parts, stages: null };
    // (a rocket needs something that controls it: the older ones did without)
    if (!L.some((it) => it.k === 'capsule' || it.k === 'probe')) { let i = L.findIndex((it) => it.k === 'sat'); if (i >= 0) i++; else i = L.findIndex((it) => it.k !== 'chute' && it.k !== 'cone'); const near = L.slice(i).find((it) => it.d && !flat.has(it.k)); L = [...L.slice(0, Math.max(0, i)), { k: 'probe', d: near?.d || 2, thin: true }, ...L.slice(Math.max(0, i))]; }
    let rho = 1.03; const R = []; for (let i = L.length - 1; i >= 0; i--) { if (L[i].k === 'engine') rho = ENGINES[L[i].kind][8]; if (L[i].k === 'sep') rho = 1.03; R[i] = rho; }
    const wide = (i) => { for (let r = 1; r < L.length; r++) for (const j of [i + r, i - r]) if (L[j]?.d && L[j].k !== 'boost') return L[j].d; return 3; }; let y = 0, cover = [];
    const put = (k, h, o = {}) => { const p = fresh(k, { ...o, ...(ITEMS[k].size || h === undefined ? {} : { h }) }); p.y = y + p.h / 2; y += p.h; parts.push(p); return p; }, both = (k, o, at, half) => { for (const s of [1, -1]) { const p = fresh(k, o); p.x = s * (half + p.w / 2); p.flip = s < 0; p.y = at(p); parts.push(p); } };
    const top = () => { let t = 0; for (const p of parts) if (!ITEMS[p.k].side && Math.abs(p.x) < 0.01) t = Math.max(t, p.y + p.h / 2); return t; };
    for (let i = L.length - 1; i >= 0; i--) {
      const it = L[i], d = it.d || wide(i), later = [];
      if (it.k === 'engine') put('engine', undefined, { kind: it.kind, n: Math.max(1, Math.round(it.n)) });
      else if (it.k === 'tank') put('tank', Math.max(0.3, it.f / (R[i] * area(it.d))), { w: it.d, skin: it.skin });
      else if (it.k === 'sep') put('sep', 0.35, { w: d }); else if (it.k === 'shield') put('shield', 0.08 * it.d, { w: it.d }); else if (it.k === 'cone') put('cone', 1.35 * it.d, { w: it.d }); else if (it.k === 'capsule') put('capsule', undefined, { w: it.d, m: it.m });
      else if (it.k === 'sat') put('sat', Math.min(4 * it.d, Math.max(0.6 * it.d, it.m / (0.18 * area(it.d)))), { w: it.d, m: it.m, kind: it.kind }); else if (it.k === 'probe') put('control', it.thin ? 0.3 : 0.4 * it.d, { w: it.d }); else if (it.k === 'truss') put('truss', it.l, { w: it.d }); else if (it.k === 'adapter') put('adapter', Math.max(0.5, Math.abs(it.d - it.t) * 0.9), { w: it.d, t: it.t });
      else if (it.k === 'chute') put('chute', undefined, { w: Math.max(0.3, Math.sqrt(it.A / 640)) });
      else if (it.k === 'fairing') { const lo = cover.length ? cover[0].y - cover[0].h / 2 : y, w = Math.max(it.d, ...cover.map((p) => Math.max(p.w, p.t || 0) * 1.06)), h = y - lo + 1.15 * it.d, p = fresh('fairing', { w, h }); p.y = lo + h / 2; parts.push(p); y = lo + h; }
      else later.push(it);
      if (inside.has(it.k)) { if (!flat.has(it.k)) cover.push(parts[parts.length - 1]); } else if (!flat.has(it.k)) cover = [];
    }
    // what is at the sides: from the part it was listed over or under
    let at = 0; const walls = (yy) => { let w = 0; for (const p of parts) if (!ITEMS[p.k].side && Math.abs(p.x) < 0.01 && p.k !== 'fairing' && yy >= p.y - p.h / 2 - 1e-6 && yy <= p.y + p.h / 2 + 1e-6) w = Math.max(w, p.w); return w / 2; }, solid = parts.filter((p) => !ITEMS[p.k].side && p.k !== 'fairing').slice(); let q = 0; void at;
    for (let i = L.length - 1; i >= 0; i--) {
      const it = L[i]; if (!flat.has(it.k)) { if (it.k !== 'fairing') q++; continue; } const below = solid[q - 1], above = solid.slice(q).find((p) => ['tank', 'capsule', 'sat', 'control'].includes(p.k)), host = it.k === 'rcs' || it.k === 'solar' || it.k === 'grid' ? (below && ['tank', 'sat', 'capsule', 'control'].includes(below.k) ? below : above) : above && above.k === 'tank' ? above : below?.k === 'tank' ? below : [...solid].slice(0, q + 1).reverse().find((p) => p.k === 'tank') || above || below; if (!host) continue; const d = host.w, lo = host.y - host.h / 2, hi = host.y + host.h / 2, half = host.k === 'capsule' ? host.w * 0.28 : d / 2;
      if (it.k === 'fins') both('fins', { w: d * 0.45, h: Math.min(d * 1.05, host.h) }, (p) => lo + p.h / 2, half);
      else if (it.k === 'legs') { const under = solid.filter((p) => p.k === 'engine' && p.y < host.y).reduce((m, p) => Math.max(m, lo - (p.y - p.h / 2)), 0); both('legs', { h: Math.max(1.2, 0.8 * d, 2 * under + 0.9), w: 0.12 * d, keep: it.keep }, (p) => lo + p.h / 2 - 0.02, half); } else if (it.k === 'rcs') both('rcs', { w: 0.09 * d }, (p) => hi - p.h * 0.8, half); else if (it.k === 'grid') both('grid', { w: 0.42 * d, h: 0.3 * d }, (p) => hi - p.h * 0.8, half); else if (it.k === 'solar') both('solar', { w: 1.7 * d, h: Math.min(0.8 * d, host.h * 0.9) }, () => host.y, half);
      else { const each = Math.ceil(it.n / 2), len = it.f / (1.6 * area(it.d)) + 0.7 * it.d; for (const s of it.n < 2 ? [1] : [1, -1]) { let x = half; for (let c = 0; c < each; c++) { const S = fresh('ssep', { w: 0.3, h: Math.min(2, len * 0.2) }), low = Math.max(0, lo - 0.5), B = it.kind === 'solid' ? [fresh('srb', { w: it.d, h: len, t: it.s })] : [fresh('engine', { kind: 'kero', n: 9, h: 1.6 * Math.sqrt(((it.f / it.s) * 282 * G0) / (9 * 845)) }), fresh('tank', { w: it.d, h: it.f / (1.03 * area(it.d)) })]; let yy = low; B.push(fresh('cone', { w: it.d, h: 1.1 * it.d })); for (const p of B) { p.x = s * (x + S.w + it.d / 2); p.y = yy + p.h / 2; yy += p.h; parts.push(p); } S.x = s * (x + S.w / 2); S.y = Math.min(B[B.length - 2].y + B[B.length - 2].h / 4, hi - S.h / 2); parts.push(S); x += S.w + it.d; } } }
    }
    void walls; void top; return { parts, stages: null };
  }

  /* ================= outlines and joints ================= */
  const turn = (p, x, y) => { const a = p.r * RAD, c = Math.cos(a), s = Math.sin(a), X = p.flip ? -x : x; return [p.x + X * c - y * s, p.y + X * s + y * c]; };
  /** Its outline on the drawing, anticlockwise. */
  const outline = (p, q = hullOf(p)) => { const L = q.map(([x, y]) => turn(p, x, y)); return p.flip ? L.reverse() : L; };
  const hullOf = (p) => (ITEMS[p.k].hull || box)(p.k === 'solar' && !p.out ? { ...p, w: Math.min(0.18, p.w), off: 1 } : p).map(([x, y]) => (p.k === 'solar' && !p.out ? [x - p.w / 2 + Math.min(0.18, p.w) / 2, y] : [x, y]));
  /** Where others can be joined to it: [x1, y1, x2, y2, which edge] with the outside at the right of the way from 1 to 2. */
  const joints = (p) => { const T = ITEMS[p.k], H = hullOf(p); return T.edges.map((i) => { const a = turn(p, ...H[i]), b = turn(p, ...H[(i + 1) % H.length]); return p.flip ? [...b, ...a, i] : [...a, ...b, i]; }); };
  /** How far apart two edges that face each other are, and how much of them lies side by side: [gap, overlap, slide], or null. */
  function facing(a, b) {
    const ax = a[2] - a[0], ay = a[3] - a[1], la = Math.hypot(ax, ay), bx = b[2] - b[0], by = b[3] - b[1], lb = Math.hypot(bx, by); if (la < 1e-6 || lb < 1e-6) return null; const ux = ax / la, uy = ay / la; if ((ux * bx + uy * by) / lb > -0.985) return null;
    const nx = uy, ny = -ux, gap = ((b[0] + b[2]) / 2 - a[0]) * nx + ((b[1] + b[3]) / 2 - a[1]) * ny, t0 = (b[0] - a[0]) * ux + (b[1] - a[1]) * uy, t1 = (b[2] - a[0]) * ux + (b[3] - a[1]) * uy, lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(la, Math.max(t0, t1)); return [gap, hi - lo, la / 2 - (t0 + t1) / 2, nx, ny, ux, uy, la, lb];
  }
  /** Do these two hold each other? The edges they do it with, or null. An engine's lower end only sits on a separator, a port or a shield. */
  function joined(p, q, Jp = joints(p), Jq = joints(q)) {
    if (Math.hypot(p.x - q.x, p.y - q.y) > (Math.hypot(p.w, p.h) + Math.hypot(q.w, q.h)) / 2 + 0.3) return null; const low = (a, i, b) => a.k === 'engine' && i === 0 && !['sep', 'dock', 'shield'].includes(b.k); let best = null;
    for (const a of Jp) for (const b of Jq) { if (low(p, a[4], q) || low(q, b[4], p)) continue; const f = facing(a, b); if (!f || Math.abs(f[0]) > 0.09 || f[1] < Math.min(0.06, 0.3 * Math.min(f[7], f[8]))) continue; if (!best || f[1] > best.len) best = { ea: a[4], eb: b[4], len: f[1] }; }
    if (!best && p.k === 'dock' && q.k === 'dock') { const A = portOf(p), B = portOf(q); if (Math.hypot(A.x - B.x, A.y - B.y) < 0.12 && A.nx * B.nx + A.ny * B.ny < -0.98) return { ea: 2, eb: 2, len: 1, dock: true }; } return best;
  }
  /** The middle of a docking port's face, and which way it looks. */
  const portOf = (p) => { const [x, y] = turn(p, 0, p.h / 2), [a, b] = turn(p, 0, p.h / 2 + 1); return { x, y, nx: a - x, ny: b - y }; };
  function joinAll(parts) { const J = parts.map(joints), out = []; for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) { const f = joined(parts[i], parts[j], J[i], J[j]); if (f) out.push({ a: parts[i].id, b: parts[j].id, ...f }); } return out; }
  /** What hangs together: lists of parts. cut: joints that don't count. */
  function groupsOf(parts, J, cut = null) {
    const up = new Map(parts.map((p) => [p.id, p.id])), find = (i) => { while (up.get(i) !== i) i = up.get(i); return i; }; for (const j of J) if (up.has(j.a) && up.has(j.b) && !cut?.(j)) up.set(find(j.a), find(j.b)); const m = new Map(); for (const p of parts) { const r = find(p.id); if (!m.has(r)) m.set(r, []); m.get(r).push(p); } return [...m.values()];
  }

  /* ================= a craft ================= */
  const rootOf = (parts, home) => parts.filter((p) => ITEMS[p.k].ctrl).sort((a, b) => (home ? (b.own === home) - (a.own === home) : 0) || (b.k === 'capsule') - (a.k === 'capsule') || b.y - a.y)[0] || null, SEPS = new Set(['sep', 'ssep']);
  /** What a design makes: its rockets, each by itself (what is not joined is another one): [craft, …], the one that can be controlled (or the heaviest) first. */
  function crafts(d) {
    const parts = d.parts.map((p, i) => ({ ...p, id: i })), J = joinAll(parts), out = groupsOf(parts, J).map((L) => { const has = new Set(L.map((p) => p.id)); return craftOf(L, J.filter((j) => has.has(j.a)), d.stages ? d.stages.map((g) => g.filter((i) => has.has(i))).filter((g) => g.length) : null, true); });
    return out.sort((a, b) => (b.ctrl ? 1 : 0) - (a.ctrl ? 1 : 0) || b.M - a.M);
  }
  const build = (d) => crafts(Array.isArray(d) || typeof d === 'string' ? read(d) : d)[0] || craftOf([], [], []);
  function craftOf(parts, J, stages, fill = false) {
    const v = { parts, joints: J, stages: stages || [], next: 0, thr: 0, rcs: true, armed: false };
    if (fill) { shareOut(v); for (const g of v.tanks) { const kind = feedKind(v, g); g.rho = kind ? ENGINES[kind][8] : 1.03; for (const p of g.list) { p.rho = g.rho; p.cap = area(p.w) * p.h * g.rho * 1000; p.fuel = (p.cap * p.fill) / 100; } } for (const p of parts) if (p.k === 'srb') p.cap = p.fuel = srbFuel(p) * 1000; }
    if (!stages) v.stages = suggest(v); settle(v); return v;
  }
  /** Tanks that touch are one; each engine gets the ones it is fixed to, or else the nearest ones without a separator between. */
  function shareOut(v) {
    const T = v.parts.filter((p) => p.k === 'tank'), is = new Set(T.map((p) => p.id)), by = new Map(v.parts.map((p) => [p.id, p])), near = new Map(v.parts.map((p) => [p.id, []])); for (const j of v.joints) { near.get(j.a)?.push([j.b, j]); near.get(j.b)?.push([j.a, j]); } v.near = near; v.by = by;
    v.tanks = groupsOf(T, v.joints.filter((j) => is.has(j.a) && is.has(j.b) && !j.dock)).map((list, i) => { for (const p of list) p.pool = i; return { i, list }; });
    for (const e of v.parts) if (e.k === 'engine') { e.feed = []; let ring = [e.id]; const seen = new Set(ring); while (ring.length && !e.feed.length) { const next = []; for (const i of ring) for (const [j] of near.get(i)) { if (seen.has(j)) continue; seen.add(j); const q = by.get(j); if (!q || SEPS.has(q.k) || q.k === 'dock' || q.k === 'engine') continue; if (q.k === 'tank') { if (!e.feed.includes(q.pool)) e.feed.push(q.pool); } else next.push(j); } ring = next; } }
    // a stage that is to land by itself keeps some of its fuel: the legs say how much
    for (const g of v.tanks) g.keep = 0; const free = groupsOf(v.parts, v.joints, (j) => SEPS.has(by.get(j.a)?.k) || SEPS.has(by.get(j.b)?.k)); for (const L of free) { const k = Math.max(0, ...L.filter((p) => p.k === 'legs').map((p) => p.keep)) / 100; if (k) for (const p of L) if (p.k === 'tank') v.tanks[p.pool].keep = k; }
  }
  const feedKind = (v, g) => v.parts.filter((e) => e.k === 'engine' && e.feed.includes(g.i)).sort((a, b) => ENGINES[b.kind][2] * b.n - ENGINES[a.kind][2] * a.n)[0]?.kind;
  /* A craft as it is at a moment, for a file: plain numbers and names, and nothing that can be worked out again. */
  const HAS = ['x', 'y', 'r', 'w', 'h', 'fuel', 'cap', 'rho', 'full', 'hot', 'burnt', 'open', 'openAt', 'roll'], IS = ['flip', 'on', 'out', 'armed'], fine = (x) => +x.toPrecision(10);
  function pack(v) {
    const one = (p) => { const q = { id: p.id, k: p.k }; for (const k of HAS) if (Number.isFinite(p[k]) && p[k] !== 0) q[k] = fine(p[k]); for (const k of IS) if (p[k]) q[k] = 1; for (const T of ITEMS[p.k].props) if (p[T.key] !== T.def) q[T.key] = p[T.key]; if (p.own) q.own = p.own; return q; };
    return { p: v.parts.map(one), j: v.joints.map((j) => [j.a, j.b, j.ea, j.eb, fine(j.len || 0), j.dock ? 1 : 0]), s: v.stages, n: v.next, t: fine(v.thr || 0), a: v.armed ? 1 : 0, al: v.alone ? 1 : 0, ...(v.home ? { h: v.home } : {}) };
  }
  /** Back from a file. Only what it knows, within limits; null when it makes no sense. */
  function unpack(d) {
    if (!d || !Array.isArray(d.p) || d.p.length > 4 * MOST) return null; const parts = [], ids = new Set(), name = (x) => (typeof x === 'string' && x.length <= 64 ? x : undefined);
    for (const q of d.p) {
      if (!q || !Object.hasOwn(ITEMS, q.k) || !Number.isInteger(q.id) || q.id < 0 || ids.has(q.id)) continue; const T = ITEMS[q.k], p = { k: q.k, id: q.id }; ids.add(q.id); for (const k of HAS) { const x = +q[k]; if (Number.isFinite(x)) p[k] = clamp(x, -1e9, 1e12); } p.x ??= 0; p.y ??= 0; p.r ??= 0; p.w = clamp(p.w ?? T.w, 0.01, 200); p.h = clamp(p.h ?? T.h, 0.01, 200); for (const k of IS) p[k] = !!q[k];
      for (const P of T.props) { const x = q[P.key]; p[P.key] = x === undefined ? P.def : P.type === 'select' ? (P.options.includes(x) ? x : P.def) : Number.isFinite(+x) ? clamp(P.type === 'int' ? Math.round(+x) : +x, P.min, P.max) : P.def; } if (p.k === 'tank' || p.k === 'srb') { p.cap = Math.max(0, p.cap || 0); p.fuel = clamp(p.fuel || 0, 0, p.cap); } if (p.k === 'tank') p.rho = clamp(p.rho || 1.03, 0.01, 20); p.open ??= 0; p.hot ??= 0; const own = name(q.own); if (own) p.own = own; parts.push(p);
    }
    if (!parts.length) return null; const J = (Array.isArray(d.j) ? d.j : []).filter((j) => Array.isArray(j) && ids.has(j[0]) && ids.has(j[1]) && j[0] !== j[1]).slice(0, 4000).map(([a, b, ea, eb, len, dock]) => ({ a, b, ea: +ea || 0, eb: +eb || 0, len: +len || 0, ...(dock ? { dock: true } : {}) }));
    const v = { parts, joints: J, stages: (Array.isArray(d.s) ? d.s : []).slice(0, 200).map((g) => (Array.isArray(g) ? g.filter((i) => ids.has(i)) : [])), next: clamp(Math.round(+d.n || 0), 0, 200), thr: clamp(+d.t || 0, 0, 1), rcs: true, armed: !!d.a, alone: !!d.al }; const home = name(d.h); if (home) v.home = home; const n = v.stages.length, keep = v.stages.slice(); settle(v); v.stages = keep.map((g) => g.filter((i) => v.by.has(i))); void n; return v;
  }
  /** After its parts have changed: what is joined to what, what is under a fairing, how large it is. */
  function settle(v) {
    shareOut(v); const F = v.parts.filter((p) => p.k === 'fairing'), root = rootOf(v.parts, v.home); v.root = root; v.ctrl = !!root; v.face = root ? (root.r * RAD) : 0; v.air = new Map();
    for (const p of v.parts) { p.hull = outline(p); p.dry = dryOf(p); p.in = p.k !== 'fairing' && F.some((f) => holds(f.hull || (f.hull = outline(f)), p.x, p.y)); p.b = Math.hypot(p.w, p.h) / 2; }
    const X = v.parts.flatMap((p) => p.hull.map((q) => q[0])), Y = v.parts.flatMap((p) => p.hull.map((q) => q[1])); v.box = v.parts.length ? [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)] : [0, 0, 0, 0]; v.feet = v.parts.filter((p) => !p.in).flatMap((p) => [...p.hull.map((q) => [q[0], q[1], p]), ...(p.k === 'legs' && p.out ? [[...turn(p, p.w / 2 + p.h * 0.5, -p.h), p]] : [])]);
    v.stages = v.stages.map((g) => g.filter((i) => v.by.has(i))); weigh(v); return v;
  }
  const dryOf = (p) => (p.k === 'tank' ? p.cap * ((p.rho || 1.03) < 0.1 ? 0.13 : p.rho < 0.6 ? 0.09 : 0.05) : ITEMS[p.k].mass(p) * 1000);
  const holds = (H, x, y) => { let s = 0; for (let i = 0; i < H.length; i++) { const [a, b] = H[i], [c, d] = H[(i + 1) % H.length], q = (c - a) * (y - b) - (d - b) * (x - a); if (Math.abs(q) < 1e-9) continue; if (s && Math.sign(q) !== s) return false; s = Math.sign(q); } return true; };
  /** Its mass, where the middle of that is, and how hard it is to turn. */
  function weigh(v) {
    let m = 0, x = 0, y = 0; for (const p of v.parts) { const q = p.dry + (p.fuel || 0); m += q; x += q * p.x; y += q * p.y; } m = Math.max(m, 1); x /= m; y /= m; let I = 0; for (const p of v.parts) { const q = p.dry + (p.fuel || 0); I += q * ((p.x - x) ** 2 + (p.y - y) ** 2 + (p.w * p.w + p.h * p.h) / 12); }
    v.M = m; v.cx = x; v.cy = y; v.I = Math.max(I, 1); v.R = Math.max(...v.feet.map((q) => Math.hypot(q[0] - x, q[1] - y)), 0.3); for (const g of v.tanks) { g.fuel = 0; g.cap = 0; for (const p of g.list) { g.fuel += p.fuel; g.cap += p.cap; } } return v;
  }
  const mass = (v) => v.M, length = (v) => v.box[3] - v.box[1], widest = (v) => v.box[2] - v.box[0];
  const clone = (v) => { if (!v) return v; const w = { ...v, parts: v.parts.map((p) => ({ ...p })), joints: v.joints.slice(), stages: v.stages.map((g) => g.slice()) }; settle(w); return w; };

  /* ---------- fuel ---------- */
  /** What a group of tanks may still give: not what it keeps for its landing (once it is alone, it may). */
  const usable = (v, g) => Math.max(0, g.fuel - (v.alone ? 0 : g.keep * g.cap));
  const drain = (g, kg) => { const f = g.fuel > 0 ? Math.max(0, 1 - kg / g.fuel) : 0; for (const p of g.list) p.fuel *= f; g.fuel *= f; };
  /** From one group of tanks into another, so many kg (as many as there are, and fit). It shifts the rocket's weight. */
  function pump(v, a, b, kg) { const A = v.tanks[a], B = v.tanks[b]; if (!A || !B || A === B) return 0; const x = Math.min(kg, A.fuel, B.cap - B.fuel); if (!(x > 1e-9)) return 0; drain(A, x); const room = B.cap - B.fuel; for (const p of B.list) p.fuel += (x * (p.cap - p.fuel)) / room; weigh(v); return x; }

  /* ---------- engines ---------- */
  const fed = (v, e) => (e.k === 'srb' ? e.fuel > 1e-3 : !!e.feed?.some((i) => usable(v, v.tanks[i]) > 1e-3));
  const lit = (v) => v.parts.filter((p) => p.on && fed(v, p));
  /** Thrust in the ground's air (pr = 1) and in space (N), and what it burns (kg/s), full on. */
  const engine = (e) => { if (e.k === 'srb') { const f = e.cap / e.t; return [f * 242 * G0, f * 268 * G0, f]; } const E = ENGINES[e.kind], s = e.n * thrustScale(e) * 1000; return [E[1] * s, E[2] * s, (E[2] * s) / (E[4] * G0)]; };
  /** What pushes it now: { F, flow, fx, fy (N, in its own axes), M (N·m about its middle), turn: how hard its engines can turn it }. */
  function push(v, pr) {
    const out = { F: 0, flow: 0, fx: 0, fy: 0, M: 0, turn: 0, use: [] }, k = clamp(pr, 0, 40); for (const e of v.parts) { if (!e.on) continue; const thr = e.k === 'srb' ? 1 : v.thr; if (!(thr > 0) || !fed(v, e)) continue; const [Fs, Fv, flow] = engine(e), F = Math.max(0, Fv - (Fv - Fs) * k) * thr, a = e.r * RAD, x = -Math.sin(a) * F, y = Math.cos(a) * F, [px, py] = turn(e, 0, -e.h / 2); out.fx += x; out.fy += y; out.M += (px - v.cx) * y - (py - v.cy) * x; out.flow += flow * thr; out.turn += e.k === 'srb' ? 0 : F * 0.1 * Math.hypot(px - v.cx, py - v.cy); out.use.push([e, flow * thr]); } out.F = Math.hypot(out.fx, out.fy); return out;
  }
  /** Burns for dt seconds. */
  function burn(v, P, dt) { for (const [e, f] of P.use) { if (e.k === 'srb') { e.fuel = Math.max(0, e.fuel - f * dt); continue; } const G = e.feed.map((i) => v.tanks[i]).filter((g) => usable(v, g) > 0), all = G.reduce((s, g) => s + usable(v, g), 0); for (const g of G) drain(g, Math.min(usable(v, g), (f * dt * usable(v, g)) / all)); } weigh(v); }
  /** How long until something it burns runs out (s). */
  function lasts(v, P) { let t = Infinity; const need = new Map(); for (const [e, f] of P.use) { if (e.k === 'srb') { t = Math.min(t, e.fuel / f); continue; } const G = e.feed.map((i) => v.tanks[i]).filter((g) => usable(v, g) > 0), all = G.reduce((s, g) => s + usable(v, g), 0); for (const g of G) need.set(g, (need.get(g) || 0) + (f * usable(v, g)) / all); } for (const [g, f] of need) if (f > 0) t = Math.min(t, usable(v, g) / f); return t; }

  /* ================= stages ================= */
  /** Which joints open when a separator goes: the ones at its upper side; one at a side, towards what steers the rocket. */
  function opens(v, p) {
    const J = v.joints.filter((j) => j.a === p.id || j.b === p.id), edge = (j) => (j.a === p.id ? j.ea : j.eb), other = (j) => (j.a === p.id ? j.b : j.a); if (p.k === 'dock') return J.filter((j) => j.dock); if (p.k === 'sep') return J.filter((j) => edge(j) === 2);
    const root = v.root || v.parts.reduce((a, b) => (dryOf(b) > dryOf(a) ? b : a)), rest = groupsOf(v.parts.filter((q) => q !== p), v.joints.filter((j) => !J.includes(j))).find((L) => L.includes(root)); const in_ = new Set(rest?.map((q) => q.id)); const L = J.filter((j) => in_.has(other(j))); return L.length ? L : J.filter((j) => edge(j) === 3);
  }
  /** What there is to do in a part: its part in a stage. */
  const ACTS = { engine: 'light', srb: 'light', sep: 'split', ssep: 'split', chute: 'arm', schute: 'arm', fairing: 'bare', legs: 'out', solar: 'out', dock: 'undock' };
  /** Does what these parts are for: { lit, away: [crafts that have come off], armed, bare: [fairings], out }. */
  function act(v, ids, on) {
    const E = { lit: 0, away: [], armed: 0, bare: [], out: 0 }, cut = new Set(); for (const i of ids) { const p = v.by.get(i); if (!p) continue; const a = ACTS[p.k]; if (a === 'light') { p.on = on ?? true; if (p.on) E.lit++; } else if (a === 'arm') { p.armed = true; v.armed = true; E.armed++; } else if (a === 'out') { p.out = on ?? !p.out; E.out++; } else if (a === 'bare') E.bare.push(p); else if (a) { (E.at ||= []).push([p.x, p.y, p.w]); for (const j of opens(v, p)) cut.add(j); } }
    if (E.bare.length) v.parts = v.parts.filter((p) => !E.bare.includes(p)); if (cut.size) v.joints = v.joints.filter((j) => !cut.has(j)); if (E.bare.length || cut.size) E.away = part(v); else settle(v); return E;
  }
  /** After joints have gone (or parts): v keeps what its control hangs on (or most of it); the rest are crafts of their own. */
  function part(v) {
    const has = new Set(v.parts.map((p) => p.id)); v.joints = v.joints.filter((j) => has.has(j.a) && has.has(j.b)); const L = groupsOf(v.parts, v.joints); if (L.length < 2) { settle(v); return []; } const heavy = (g) => g.reduce((s, p) => s + (p.dry || 0) + (p.fuel || 0), 0); const root = v.root && v.parts.includes(v.root) ? v.root : rootOf(v.parts, v.home), main = L.find((g) => g.includes(root)) || L.sort((a, b) => heavy(b) - heavy(a))[0];
    const out = L.filter((g) => g !== main).map((g) => { const in_ = new Set(g.map((p) => p.id)), w = { ...v, parts: g, joints: v.joints.filter((j) => in_.has(j.a)), stages: v.stages.slice(v.next).map((s) => s.filter((i) => in_.has(i))).filter((s) => s.length), next: 0, armed: false }; settle(w); return w; }); v.parts = main; const left = new Set(main.map((p) => p.id)); v.joints = v.joints.filter((j) => left.has(j.a)); settle(v); return out;
  }
  const fire = (v) => { const g = v.stages[v.next]; if (!g) return null; v.next++; return act(v, g); };
  /** The parts that would leave with a stage's separators. */
  function leaving(v, g) { const cut = new Set(g.flatMap((i) => { const p = v.by.get(i); return p && (SEPS.has(p.k) || p.k === 'dock') ? opens(v, p) : []; })); if (!cut.size) return []; const L = groupsOf(v.parts, v.joints, (j) => cut.has(j)), main = L.find((q) => q.includes(v.root)) || L.sort((a, b) => b.length - a.length)[0]; return L.filter((q) => q !== main).flat(); }
  /** Is it time for the next stage? As a pilot would say: when what drops off is empty, a fairing when the air is gone, a parachute never by itself. */
  function due(v, thin = true) {
    const g = v.stages[v.next]; if (!g) return false; const P = g.map((i) => v.by.get(i)).filter(Boolean); if (!P.length) return true; const on = lit(v), kinds = new Set(P.map((p) => ACTS[p.k])); if (kinds.has('arm')) return false;
    if (![...kinds].some((k) => k === 'light' || k === 'split' || k === 'undock')) return kinds.has('bare') ? thin || !on.length : !on.length; if (kinds.has('bare') && !thin && on.length) return false; if (!on.length) return true; const go = new Set(leaving(v, g)); if (!go.size) return false; const E = [...go].filter((p) => p.on); return E.length ? !E.some((p) => fed(v, p)) : false;
  }
  /** The stages as one would order them: what stands lowest burns first, boosters at the sides go before the stage they are on, a fairing after the first stage, the parachutes last. */
  function suggest(v) {
    if (!v.by) shareOut(v); const parts = v.parts, by = v.by, root = rootOf(parts) || parts.filter((p) => !SEPS.has(p.k) && p.k !== 'fairing').sort((a, b) => b.y - a.y)[0]; if (!root) return []; const S = parts.filter((p) => SEPS.has(p.k)), secs = groupsOf(parts.filter((p) => !SEPS.has(p.k) && p.k !== 'fairing'), v.joints), of = new Map(); secs.forEach((L, i) => L.forEach((p) => of.set(p.id, i)));
    const links = S.map((s) => ({ s, ends: [...new Set(v.near.get(s.id).map(([j]) => of.get(j)).filter((x) => x !== undefined))] })), home = of.get(root.id), dist = new Map([[home, 0]]), up = new Map(), ring = [home]; while (ring.length) { const i = ring.shift(); for (const l of links) if (l.ends.includes(i)) for (const j of l.ends) if (!dist.has(j)) { dist.set(j, dist.get(i) + 1); up.set(j, l); l.to = i; ring.push(j); } }
    const eng = (i) => secs[i].filter((p) => p.k === 'engine' || p.k === 'srb'), low = (i) => Math.min(...secs[i].map((p) => p.y - p.h / 2)), out = [], left = new Set([...dist.keys()]), lit_ = new Set(), light = (i) => eng(i).filter((p) => !lit_.has(p.id)).map((p) => { lit_.add(p.id); return p.id; });
    // at the start: the lowest section with engines, and what is fixed to its sides
    const E = [...left].filter((i) => eng(i).length); if (E.length) { const first = E.reduce((a, b) => (low(b) < low(a) - 0.6 || (Math.abs(low(b) - low(a)) <= 0.6 && dist.get(b) < dist.get(a)) ? b : a)), g = light(first), L = [first]; for (const l of links) if (l.s.k === 'ssep' && l.ends.some((i) => L.includes(i))) for (const i of l.ends) if (!L.includes(i)) { L.push(i); if (Math.abs(low(i) - low(first)) < 0.35 * Math.max(6, length_(secs[first]))) g.push(...light(i)); } for (const i of L.slice(1)) for (const l of links) if (l.s.k === 'ssep' && l.ends.includes(i)) for (const j of l.ends) if (!L.includes(j)) { L.push(j); g.push(...light(j)); } if (g.length) out.push(g); }
    for (let n = 0; n < 40 && left.size > 1; n++) {
      const leaf = [...left].filter((i) => i !== home && ![...left].some((j) => j !== i && up.get(j)?.to === i)); if (!leaf.length) break; const side = leaf.filter((i) => up.get(i).s.k === 'ssep'), below = leaf.filter((i) => up.get(i).s.k === 'sep' && low(i) < low(home)); let go;
      if (side.length) { const far = Math.max(...side.map((i) => dist.get(i))), a = side.filter((i) => dist.get(i) === far)[0]; go = side.filter((i) => up.get(i).to === up.get(a).to || (dist.get(i) === far && Math.abs(Math.abs(mid(secs[i])) - Math.abs(mid(secs[a]))) < 0.3)); } else go = [(below.length ? below : leaf).reduce((a, b) => (low(b) < low(a) ? b : a))];
      const g = go.map((i) => up.get(i).s.id), extra = links.filter((l) => l.ends.some((i) => go.includes(i)) && !g.includes(l.s.id) && l.ends.some((i) => !go.includes(i) && left.has(i))).map((l) => l.s.id); for (const i of go) left.delete(i); if (!side.length) for (const i of go) g.push(...light(up.get(i).to)); out.push([...new Set([...g, ...extra])]);
    }
    const F = parts.filter((p) => p.k === 'fairing').map((p) => p.id); if (F.length) out.splice(Math.min(out.length, out.length > 1 ? 2 : 1), 0, F); const C = parts.filter((p) => p.k === 'chute' || p.k === 'schute').map((p) => p.id); if (C.length) out.push(C); void by; return out;
  }
  const mid = (L) => L.reduce((s, p) => s + p.x, 0) / L.length, length_ = (L) => Math.max(...L.map((p) => p.y + p.h / 2)) - Math.min(...L.map((p) => p.y - p.h / 2));
  /** What seems wrong with a craft and its stages: [{ bad, text, ids }]. */
  function advice(v, { g = G0, air = true, ground = true } = {}) {
    const out = [], say = (text, ids = [], bad = true) => out.push({ text, ids, bad }), E = v.parts.filter((p) => p.k === 'engine' || p.k === 'srb'), staged = new Map(); v.stages.forEach((s, i) => s.forEach((q) => staged.set(q, i))); if (!v.parts.length) return out;
    if (!v.ctrl) say('Nobody can fly it: it needs a crew capsule or a control module', []); const dry = E.filter((e) => e.k === 'engine' && !e.feed.length); if (dry.length) say('An engine without a tank: fix it to one', dry.map((e) => e.id)); const no = E.filter((e) => !staged.has(e.id)); if (no.length) say('An engine that no stage lights', no.map((e) => e.id));
    const S = v.parts.filter((p) => SEPS.has(p.k)), idle = S.filter((s) => !staged.has(s.id)); if (idle.length) say('A separator in no stage: what it holds stays on', idle.map((e) => e.id)); const loose = S.filter((s) => (v.near.get(s.id) || []).length < 2); if (loose.length) say('A separator with nothing on one side', loose.map((e) => e.id));
    const C = v.parts.filter((p) => p.k === 'chute' || p.k === 'schute'), cs = C.filter((p) => !staged.has(p.id)); if (cs.length) say('A parachute in no stage: it stays shut', cs.map((e) => e.id)); for (const p of C) { const i = staged.get(p.id); if (i !== undefined && v.stages.slice(i + 1).some((s) => s.some((q) => ['engine', 'srb'].includes(v.by.get(q)?.k)))) { say('A parachute opens before the last engine is lit', [p.id]); break; } } if (v.stages[0]?.some((q) => ACTS[v.by.get(q)?.k] === 'split') && ground) say('The first stage already lets something go', v.stages[0]);
    const w = clone(v), L = phases(w); if (ground && L[0] && (air ? L[0].Fs : L[0].F) / L[0].m0 / g < 1.05) say('Too heavy: its thrust doesn’t lift it off the ground', []); if (!L.length && E.length) say('Its engines have no fuel', []); if (!E.length) say('It has no engine', [], false);
    if (ground && Math.abs(v.cx - mid(E.length ? E : v.parts)) > 0.12 * Math.max(1, widest(v))) say('Its weight isn’t over its engines: it will tip over', [], true); const caps = v.parts.filter((p) => p.k === 'capsule'); if (caps.length && air && !v.parts.some((p) => p.k === 'shield')) say('Without a heat shield a capsule burns up on the way back from orbit', caps.map((p) => p.id), false); if (caps.length && air && !C.length) say('A crew without a parachute', caps.map((p) => p.id), false); return out;
  }
  /** What is still to burn, one after the other, in space: { stage (which of them has begun), F, Fs (N), ve (m/s), fuel, m0 (kg, at its start), t (s), dv }. Uses v up: give it a clone. */
  function phases(v) {
    const out = []; for (let n = 0; n < 80; n++) {
      if (!lit(v).length || due(v)) { if (!v.stages[v.next] || !due(v)) break; const g = v.stages[v.next].map((i) => v.by.get(i)).filter(Boolean); if (g.some((p) => ACTS[p.k] === 'arm')) break; fire(v); if (!lit(v).length) continue; }
      v.thr = 1; const P = push(v, 0); if (!(P.F > 0)) { const E = v.parts.filter((p) => p.on); if (!E.length) break; E.forEach((p) => { p.on = false; }); continue; } const t = Math.min(lasts(v, P), 1e7), G = push(v, 1), m0 = v.M, fuel = P.flow * t; if (!(t > 1e-3)) { burn(v, P, 1); continue; } burn(v, P, t * (1 + 1e-9)); const last = out[out.length - 1], ve = P.F / P.flow, dv = ve * Math.log(m0 / Math.max(1, m0 - fuel)); void last; out.push({ stage: v.next, F: P.F, Fs: G.F, ve, fuel, m0, t, dv });
    } return out;
  }
  const plan = (v) => phases(clone(v));

  /* ================= the air ================= */
  /** What the air does to a craft that goes at the angle a (in its own axes), for ½ρv² = 1: { D: against its way, L: across it (to the left), M: turning it about its drawing's origin, skin: [[part, how much of the wind it takes (m²)], …] }. Newton's way: each bit of its front turns the air aside. */
  function flow(v, a) {
    const step = Math.PI / 180, key = ((Math.round(a / step) % 360) + 360) % 360, had = v.air.get(key); if (had) return had; const u = key * step, ux = Math.cos(u), uy = Math.sin(u), nx = -uy, ny = ux, N = 56, P = v.parts.filter((p) => !p.in); let lo = Infinity, hi = -Infinity; for (const p of P) for (const [x, y] of p.hull) { const s = x * nx + y * ny; lo = Math.min(lo, s); hi = Math.max(hi, s); } const out = { D: 0, L: 0, M: 0, skin: [] }; if (!P.length) return out;
    const ds = (hi - lo) / N || 1e-6, front = new Float64Array(N).fill(-Infinity), who = new Array(N), n1 = new Float64Array(N), n2 = new Float64Array(N);
    for (const p of P) { const H = p.hull; for (let i = 0; i < H.length; i++) { const [x1, y1] = H[i], [x2, y2] = H[(i + 1) % H.length], l = Math.hypot(x2 - x1, y2 - y1); if (l < 1e-9) continue; const ex = (y2 - y1) / l, ey = -(x2 - x1) / l; if (ex * ux + ey * uy <= 1e-3) continue; const s1 = x1 * nx + y1 * ny, s2 = x2 * nx + y2 * ny, t1 = x1 * ux + y1 * uy, t2 = x2 * ux + y2 * uy, a0 = Math.min(s1, s2), a1 = Math.max(s1, s2); for (let b = Math.max(0, Math.ceil((a0 - lo) / ds - 0.5)); b < N; b++) { const s = lo + (b + 0.5) * ds; if (s > a1) break; const t = t1 + ((t2 - t1) * (s - s1)) / (s2 - s1 || 1e-9); if (t > front[b]) { front[b] = t; who[b] = p; n1[b] = ex; n2[b] = ey; } } } }
    const skin = new Map(); let fx = 0, fy = 0, m = 0; for (let b = 0; b < N; b++) { const p = who[b]; if (!p) continue; const c = n1[b] * ux + n2[b] * uy, dz = ITEMS[p.k].side ? 0.3 * Math.min(p.w, p.h) : 0.785 * Math.min(p.w, 1e9), f = ds * dz * c, s = lo + (b + 0.5) * ds, x = s * nx + front[b] * ux, y = s * ny + front[b] * uy, X = -f * n1[b], Y = -f * n2[b]; fx += X; fy += Y; m += x * Y - y * X; skin.set(p, (skin.get(p) || 0) + ds * dz * c); }
    // the friction along its sides, and what it drags behind it
    let wet = 0, big = 0; for (const p of P) { if (ITEMS[p.k].side) continue; wet += p.w * p.h * Math.PI; big = Math.max(big, area(Math.min(p.w, p.h * 3))); } const rub = 0.0022 * wet + 0.09 * big; fx -= rub * ux; fy -= rub * uy; m += v.cx * -rub * uy - v.cy * -rub * ux;
    // fins push back against going sideways
    for (const p of P) { const k = ITEMS[p.k].lift; if (!k) continue; const q = p.r * RAD, ax = Math.cos(q), ay = Math.sin(q), side = ux * ax + uy * ay, f = -k * 2.2 * p.w * p.h * side; fx += f * ax; fy += f * ay; m += p.x * f * ay - p.y * f * ax; if (p.k === 'grid') { const d = 0.5 * p.w * p.h; fx -= d * ux; fy -= d * uy; m += p.x * -d * uy - p.y * -d * ux; } }
    out.D = -(fx * ux + fy * uy); out.L = fx * nx + fy * ny; out.M = m; out.fx = fx; out.fy = fy; out.skin = [...skin]; v.air.set(key, out); return out;
  }
  /** Near the speed of sound the air resists more. */
  const mach = (m) => (m < 0.75 ? 0.75 : m < 1.1 ? 0.75 + ((m - 0.75) / 0.35) * 0.75 : 0.9 + 0.6 / (1 + (m - 1.1) * 1.5));
  /** The area of the parachutes that are open, and the middle of them. */
  function canopy(v) { let A = 0, x = 0, y = 0; for (const p of v.parts) if ((p.k === 'chute' || p.k === 'schute') && p.open === 1) { const a = 640 * p.w * p.w * (p.k === 'schute' ? 3.2 : 1) * (p.full ?? 1) ** 3; const [px, py] = turn(p, 0, p.h / 2); A += a; x += a * px; y += a * py; } return A ? { A, x: x / A, y: y / A } : null; }

  /* ================= drawing: metres, y up, in the drawing's own axes ================= */
  const METAL = '#e9ebee', DARK = '#3a3d42', LINE = '#5c6066';
  const shade = (ctx, w, a, b) => { const q = ctx.createLinearGradient(-w, 0, w, 0); q.addColorStop(0, b); q.addColorStop(0.35, a); q.addColorStop(1, b); return q; };
  /** One bell of an engine, its top at y. */
  const bell = (ctx, x, y, w, l, lw) => { ctx.beginPath(); ctx.moveTo(x - w * 0.16, y); ctx.quadraticCurveTo(x - w * 0.22, y - l * 0.45, x - w / 2, y - l); ctx.lineTo(x + w / 2, y - l); ctx.quadraticCurveTo(x + w * 0.22, y - l * 0.45, x + w * 0.16, y); ctx.closePath(); ctx.fillStyle = shade(ctx, w / 2, '#8b8f96', DARK); ctx.fill(); ctx.strokeStyle = LINE; ctx.lineWidth = lw; ctx.stroke(); };
  const flame = (ctx, x, y, w, F, pr, seed, blue) => { const flick = 1 + 0.12 * Math.sin(performance.now() / 31 + seed * 2.1), l = w * (3 + 5 * Math.sqrt(F)) * flick * (1 + 0.6 * (1 - Math.min(1, pr))) * (blue ? 0.7 : 1), s = w * (0.5 + 0.9 * (1 - Math.min(1, pr))) * (blue ? 0.6 : 1), q = ctx.createLinearGradient(0, y, 0, y - l), C = blue ? ['rgba(235,250,255,0.95)', 'rgba(120,200,255,0.75)', 'rgba(60,120,255,0.3)', 'rgba(60,90,255,0)'] : ['rgba(255,250,220,0.95)', 'rgba(255,196,60,0.85)', 'rgba(255,110,20,0.45)', 'rgba(255,90,0,0)']; [0, 0.25, 0.6, 1].forEach((k, i) => q.addColorStop(k, C[i])); ctx.beginPath(); ctx.moveTo(x - w * 0.42, y); ctx.quadraticCurveTo(x - s, y - l * 0.45, x, y - l); ctx.quadraticCurveTo(x + s, y - l * 0.45, x + w * 0.42, y); ctx.fillStyle = q; ctx.fill(); };
  const trace = (ctx, H) => { ctx.beginPath(); H.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
  /** A tank's finish. */
  function skin(ctx, p, y, w, h, line) {
    const [a, b] = { orange: ['#e08a3c', '#a85a1c'], steel: ['#dfe4ea', '#7f8790'], black: ['#4a4f57', '#1f2226'] }[p.skin] || [METAL, '#bfc3c9']; ctx.beginPath(); ctx.rect(-w / 2, y, w, h); ctx.fillStyle = shade(ctx, w / 2, a, b); ctx.fill(); if (['checks', 'stripes', 'steel'].includes(p.skin)) { ctx.save(); ctx.beginPath(); ctx.rect(-w / 2, y, w, h); ctx.clip();
      if (p.skin === 'steel') { ctx.beginPath(); for (let q = y + w * 0.4; q < y + h; q += w * 0.4) { ctx.moveTo(-w / 2, q); ctx.lineTo(w / 2, q); } ctx.globalAlpha *= 0.3; ctx.stroke(); } else { ctx.fillStyle = 'rgba(30,33,38,0.88)'; if (p.skin === 'checks') { ctx.fillRect(-w / 2, y + h * 0.55, w / 2, h * 0.17); ctx.fillRect(0, y + h * 0.72, w / 2, h * 0.17); ctx.fillRect(-w / 2, y + h * 0.08, w / 2, h * 0.2); } else for (const k of [-0.32, 0, 0.32]) ctx.fillRect(k * w - w * 0.06, y, w * 0.12, h); } ctx.restore(); } line(-w / 2, y, w, h);
  }
  /** One part, around its own middle. o: { px (metres in a pixel), color, thr, pr, on, live (in flight), see (through fairings), chute (how far open, for a picture) } */
  function drawPart(ctx, p, o) {
    const lw = 1.2 * o.px, w = p.w, h = p.h, y0 = -h / 2; ctx.lineWidth = lw; ctx.strokeStyle = LINE; ctx.lineJoin = 'round';
    const line = (x, y, a, b) => { ctx.beginPath(); ctx.rect(x, y, a, b); ctx.stroke(); }, rect = (x, y, a, b, f) => { ctx.beginPath(); ctx.rect(x - a / 2, y, a, b); ctx.fillStyle = f; ctx.fill(); ctx.stroke(); }, fill = (H, f) => { trace(ctx, H); ctx.fillStyle = f; ctx.fill(); ctx.stroke(); }, hull = () => ITEMS[p.k].hull(p);
    const canopy_ = (x, y, A, full) => { const R = Math.sqrt(A / Math.PI) * 0.75 * full, top = y + R * 2.4; ctx.save(); if (o.up !== undefined) { ctx.translate(x, y); ctx.rotate(o.up); ctx.translate(-x, -y); } ctx.beginPath(); for (const t of [-1, -0.5, 0, 0.5, 1]) { ctx.moveTo(x, y); ctx.lineTo(x + R * t, top); } ctx.lineWidth = lw * 0.7; ctx.stroke(); for (let i = 0; i < 6; i++) { const a = Math.PI * (1 - i / 6), b = Math.PI * (1 - (i + 1) / 6); ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x + R * Math.cos(a), top + R * 0.75 * Math.sin(a)); ctx.quadraticCurveTo(x + R * 1.08 * Math.cos((a + b) / 2), top + R * 0.82 * Math.sin((a + b) / 2), x + R * Math.cos(b), top + R * 0.75 * Math.sin(b)); ctx.closePath(); ctx.fillStyle = i % 2 ? '#f5f5f7' : '#ff6a1c'; ctx.fill(); ctx.lineWidth = lw; ctx.stroke(); } ctx.restore(); };
    switch (p.k) {
      case 'engine': { const E = ENGINES[p.kind], s = h / E[7], b = E[6] * s, m = Math.min(p.n, p.n > 9 ? 7 : p.n > 4 ? 5 : p.n > 2 ? 2 : p.n), blue = p.kind === 'ion' || p.kind.startsWith('hydro') || p.kind.startsWith('meth') || p.kind === 'nuclear' || p.kind === 'spike'; for (let i = 0; i < m; i++) { const x = m === 1 ? 0 : (i / (m - 1) - 0.5) * (w - b); if (o.on && o.thr > 0) flame(ctx, x, y0 + 0.05 * h, b, o.thr, o.pr ?? 1, i, blue); if (p.kind === 'ion') { rect(x, y0 + h * 0.3, b * 0.7, h * 0.7, shade(ctx, b / 2, '#c9cdd3', '#6d747d')); rect(x, y0, b, h * 0.32, shade(ctx, b / 2, '#8fd0ff', '#2b5f9e')); } else bell(ctx, x, h / 2, b, h, lw); } if (m > 1) rect(0, h / 2 - h * 0.08, w * 0.96, h * 0.08, DARK); break; }
      case 'srb': { const n = Math.min(0.7 * w, h * 0.4); if (o.on && p.fuel > 0) flame(ctx, 0, y0 + 0.05 * n, w * 0.8, 0.85, o.pr ?? 1, 1); bell(ctx, 0, y0 + n, w * 0.8, n, lw); skin(ctx, p, y0 + n * 0.9, w, h - n * 0.9, line); ctx.fillStyle = o.color; ctx.fillRect(-w / 2, h / 2 - w * 0.3, w, w * 0.14); ctx.fillRect(-w / 2, y0 + n + w * 0.2, w, w * 0.14); break; }
      case 'tank': skin(ctx, p, y0, w, h, line); ctx.fillStyle = o.color; ctx.globalAlpha *= 0.9; ctx.fillRect(-w / 2, y0 + h - Math.min(h * 0.12, w * 0.28), w, Math.min(h * 0.08, w * 0.18)); ctx.globalAlpha /= 0.9; if (o.fuel && p.cap) { ctx.fillStyle = 'rgba(10,132,255,0.35)'; ctx.fillRect(-w / 2, y0, w, h * (p.fuel / p.cap)); } break;
      case 'capsule': fill(hull(), shade(ctx, w / 2, '#f4f5f7', '#a9adb4')); ctx.beginPath(); ctx.arc(0, -h * 0.02, w * 0.09, 0, 7); ctx.fillStyle = '#17324d'; ctx.fill(); ctx.stroke(); break;
      case 'control': rect(0, y0, w, h, shade(ctx, w / 2, '#4b5058', '#24272c')); ctx.fillStyle = '#e0b64a'; ctx.fillRect(-w / 2, y0 + h * 0.4, w, h * 0.2); ctx.beginPath(); ctx.arc(0, 0, Math.min(h * 0.2, w * 0.12), 0, 7); ctx.fillStyle = '#35c4ff'; ctx.fill(); break;
      case 'shield': ctx.beginPath(); ctx.moveTo(-w / 2, h / 2); ctx.quadraticCurveTo(0, y0 - h * 0.6, w / 2, h / 2); ctx.closePath(); ctx.fillStyle = '#5a3a26'; ctx.fill(); ctx.stroke(); break;
      case 'sep': rect(0, y0, w, h, DARK); ctx.fillStyle = '#ffcc00'; for (let i = 0; i < 5; i++) ctx.fillRect(-w * 0.45 + i * w * 0.2, y0 + h * 0.4, w * 0.1, h * 0.2); break;
      case 'ssep': rect(0, y0, w, h, DARK); ctx.fillStyle = '#ffcc00'; for (let i = 0; i < 4; i++) ctx.fillRect(-w * 0.12, y0 + h * (0.1 + i * 0.22), w * 0.24, h * 0.12); break;
      case 'cone': fill(hull(), shade(ctx, w / 2, METAL, '#b9bdc4')); ctx.save(); trace(ctx, hull()); ctx.clip(); ctx.fillStyle = o.color; ctx.fillRect(-w / 2, y0 + h * 0.06, w, Math.min(h * 0.08, w * 0.16)); ctx.restore(); break;
      case 'adapter': fill(hull(), shade(ctx, Math.max(w, p.t) / 2, METAL, '#aab0b8')); break;
      case 'chute': case 'schute': { const side = p.k === 'schute'; if (p.open === 1 || o.chute) { canopy_(side ? w * 0.2 : 0, h / 2, 640 * w * w * (side ? 3.2 : 1), o.chute || p.full || 0.05); rect(0, y0, w, h * 0.7, '#8b929b'); } else if (side) { ctx.beginPath(); ctx.roundRect(-w / 2, y0, w, h, [0, w * 0.6, w * 0.3, 0]); ctx.fillStyle = p.open ? '#8b929b' : '#ff9500'; ctx.fill(); ctx.stroke(); } else { ctx.beginPath(); ctx.moveTo(-w / 2, y0); ctx.quadraticCurveTo(-w * 0.45, y0 + h * 1.5, 0, y0 + h); ctx.quadraticCurveTo(w * 0.45, y0 + h * 1.5, w / 2, y0); ctx.closePath(); ctx.fillStyle = p.open ? '#8b929b' : '#ff9500'; ctx.fill(); ctx.stroke(); } break; }
      case 'fins': fill(hull(), o.color); break;
      case 'grid': { ctx.beginPath(); ctx.rect(-w / 2, y0, w, h); ctx.fillStyle = 'rgba(90,96,104,0.45)'; ctx.fill(); ctx.stroke(); ctx.beginPath(); for (let i = 1; i < 4; i++) { ctx.moveTo(-w / 2 + (w * i) / 4, y0); ctx.lineTo(-w / 2 + (w * i) / 4, h / 2); } for (let i = 1; i < 3; i++) { ctx.moveTo(-w / 2, y0 + (h * i) / 3); ctx.lineTo(w / 2, y0 + (h * i) / 3); } ctx.strokeStyle = DARK; ctx.stroke(); break; }
      case 'legs': { const k = p.out ? 1 : 0; ctx.strokeStyle = DARK; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(lw * 1.4, h * 0.055); if (k) { const fx = w / 2 + h * 0.5, fy = -h; ctx.beginPath(); ctx.moveTo(-w / 2, h * 0.35); ctx.lineTo(fx, fy); ctx.moveTo(-w / 2, -h * 0.3); ctx.lineTo(-w / 2 + (fx + w / 2) * 0.62, h * 0.35 + (fy - h * 0.35) * 0.62); ctx.stroke(); ctx.lineWidth *= 1.5; ctx.beginPath(); ctx.moveTo(fx - h * 0.12, fy); ctx.lineTo(fx + h * 0.12, fy); ctx.stroke(); } else { ctx.beginPath(); ctx.moveTo(-w * 0.1, h * 0.42); ctx.lineTo(-w * 0.1, -h * 0.45); ctx.stroke(); ctx.lineWidth *= 1.4; ctx.beginPath(); ctx.moveTo(-w * 0.1, -h * 0.45); ctx.lineTo(-w * 0.1, -h * 0.3); ctx.stroke(); } ctx.lineCap = 'butt'; break; }
      case 'wheel': { const r = w / 2, cy = y0 + r; ctx.strokeStyle = DARK; ctx.lineWidth = Math.max(lw, w * 0.12); ctx.beginPath(); ctx.moveTo(0, cy); ctx.lineTo(0, h / 2); ctx.stroke(); ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(0, cy, r, 0, 7); ctx.fillStyle = DARK; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(0, cy, r * 0.55, 0, 7); ctx.fillStyle = '#b9bec5'; ctx.fill(); ctx.beginPath(); for (let i = 0; i < 5; i++) { const a = (p.roll || 0) + i * 1.2566; ctx.moveTo(0, cy); ctx.lineTo(r * 0.55 * Math.cos(a), cy + r * 0.55 * Math.sin(a)); } ctx.strokeStyle = LINE; ctx.stroke(); break; }
      case 'truss': { const n = Math.max(1, Math.round(h / w)), W = w * 0.46; ctx.lineWidth = Math.max(lw, w * 0.035); ctx.strokeStyle = '#8b929b'; ctx.beginPath(); for (const k of [-W, W]) { ctx.moveTo(k, y0); ctx.lineTo(k, h / 2); } for (let i = 0; i < n; i++) { const a = y0 + (h * i) / n, b = y0 + (h * (i + 1)) / n; ctx.moveTo(-W, a); ctx.lineTo(W, b); ctx.moveTo(W, a); ctx.lineTo(-W, b); ctx.moveTo(-W, a); ctx.lineTo(W, a); } ctx.moveTo(-W, h / 2); ctx.lineTo(W, h / 2); ctx.stroke(); break; }
      case 'dock': fill(hull(), shade(ctx, w / 2, '#c9ced5', '#7b828b')); rect(0, h / 2 - h * 0.25, w * 0.62, h * 0.25, p.docked ? '#30b553' : '#0a84ff'); break;
      case 'rcs': { rect(0, y0 + h * 0.25, w, h * 0.5, '#c9cdd3'); for (const u of [-1, 1]) fill([[-w * 0.1, u * h * 0.25], [-w * 0.35, u * h * 0.5], [w * 0.45, u * h * 0.5], [w * 0.25, u * h * 0.25]], DARK); if (o.jet) for (const [jx, jy] of o.jet) { ctx.beginPath(); ctx.moveTo(jx ? w / 2 : 0, jy * h * 0.5); ctx.lineTo((jx ? w / 2 : 0) + jx * h * 1.4 - jy * h * 0.35, jy * h * 1.9 - jx * h * 0.35); ctx.lineTo((jx ? w / 2 : 0) + jx * h * 1.4 + jy * h * 0.35, jy * h * 1.9 + jx * h * 0.35); ctx.closePath(); ctx.fillStyle = 'rgba(235,242,255,0.75)'; ctx.fill(); } break; }
      case 'solar': if (p.out || o.spread) { const a = 0.06 * w, n = Math.max(1, Math.round((w - a) / h)), W = (w - a) / n; ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(-w / 2 + a, 0); ctx.stroke(); for (let i = 0; i < n; i++) { const x = -w / 2 + a + W * (i + 0.5); rect(x, y0, W * 0.96, h, '#1d4f9e'); ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, h / 2); ctx.moveTo(x - W * 0.48, 0); ctx.lineTo(x + W * 0.48, 0); ctx.strokeStyle = 'rgba(170,205,255,0.6)'; ctx.stroke(); ctx.strokeStyle = LINE; } } else { const t = Math.min(0.18, w); rect(-w / 2 + t / 2, y0, t, h, '#1d4f9e'); } break;
      case 'sat': load(ctx, p, y0, w, h, rect); break;
      case 'fairing': case 'half': { const H = hull(); ctx.save(); if (p.k === 'fairing' && o.see) ctx.globalAlpha *= 0.42; fill(H, shade(ctx, w / 2, '#f1f3f6', '#b4b9c1')); trace(ctx, H); ctx.clip(); ctx.fillStyle = o.color; ctx.fillRect(-w, y0 + h * 0.4, 2 * w, Math.min(0.35, h * 0.04)); ctx.restore(); if (p.k === 'fairing') { ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(0, h / 2); ctx.globalAlpha *= 0.4; ctx.stroke(); ctx.globalAlpha /= 0.4; } break; }
      default: rect(0, y0, w, h, METAL);
    }
    if (p.hot > 0.4) { trace(ctx, hullOf(p)); ctx.fillStyle = `rgba(255,90,30,${Math.min(0.65, p.hot / 9)})`; ctx.fill(); }
  }
  /** What can be the payload. */
  function load(ctx, p, y, d, h, rect) {
    if (p.kind === 'scope') { rect(0, y, d, h * 0.3, shade(ctx, d / 2, '#f3d98a', '#b08a2c')); rect(0, y + h * 0.3, d * 0.85, h * 0.66, shade(ctx, d / 2, '#eef1f5', '#8d949d')); rect(0, y + h * 0.96, d * 0.9, h * 0.04, DARK); }
    else if (p.kind === 'rover') { rect(0, y, d, h * 0.5, '#e9ebee'); rect(0, y + h * 0.5, d, h * 0.1, '#1d4f9e'); rect(d * 0.28, y + h * 0.6, d * 0.06, h * 0.3, '#8b929b'); rect(d * 0.28, y + h * 0.85, d * 0.22, h * 0.15, DARK); }
    else if (p.kind === 'module') { rect(0, y, d, h, shade(ctx, d / 2, '#f4f5f7', '#a9adb4')); for (const q of [0.08, 0.9]) rect(0, y + h * q, d, h * 0.03, '#c3c8cf'); for (const k of [-0.25, 0, 0.25]) { ctx.beginPath(); ctx.arc(k * d, y + h * 0.5, Math.min(d, h) * 0.07, 0, 7); ctx.fillStyle = '#17324d'; ctx.fill(); ctx.stroke(); } }
    else { rect(0, y, d, h, shade(ctx, d / 2, '#f3d98a', '#b08a2c')); ctx.beginPath(); ctx.moveTo(-d / 2, y); ctx.lineTo(d / 2, y + h); ctx.moveTo(d / 2, y); ctx.lineTo(-d / 2, y + h); ctx.save(); ctx.globalAlpha *= 0.35; ctx.stroke(); ctx.restore(); }
  }
  /** On its place, turned and mirrored as it is. */
  const put = (ctx, p, o, fn = drawPart) => { ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r * RAD); if (p.flip) ctx.scale(-1, 1); fn(ctx, p, { ...o, on: p.on && o.live !== false, up: o.up !== undefined ? (p.flip ? -1 : 1) * (o.up - p.r * RAD) : undefined }); ctx.restore(); };
  const LAYER = { half: 5, fairing: 6, engine: 0, srb: 1, shield: 1 }, layered = (L) => L.slice().sort((a, b) => (LAYER[a.k] ?? 2) - (LAYER[b.k] ?? 2));
  /** All of a craft. o as for a part, and sel: a Set of ids that are chosen. */
  function draw(ctx, v, o) {
    for (const p of layered(v.parts)) put(ctx, p, { ...o, thr: p.k === 'srb' ? 1 : p.on && v.thr && fed(v, p) ? v.thr : 0, jet: p.k === 'rcs' ? jetsOf(p, o.jets) : null });
    // the skirt around an engine that sits on a separator
    for (const s of v.parts) if (s.k === 'sep') for (const [j, q] of v.near?.get(s.id) || []) { const e = v.by.get(j); if (e?.k !== 'engine' || s.r || e.r || (q.a === s.id ? q.ea : q.eb) !== 2) continue; const up = (v.near.get(j) || []).map(([i]) => v.by.get(i)).find((p) => p && p !== s && p.y > e.y), a = s.w / 2, b = Math.max(e.w, up ? Math.min(up.w, s.w * 1.6) : s.w) / 2, y = s.y + s.h / 2, y1 = e.y + e.h / 2; ctx.beginPath(); ctx.moveTo(s.x - a, y); ctx.lineTo(s.x - b, y1); ctx.lineTo(s.x + b, y1); ctx.lineTo(s.x + a, y); ctx.closePath(); ctx.save(); ctx.globalAlpha *= 0.62; ctx.translate(s.x, 0); ctx.fillStyle = shade(ctx, Math.max(a, b), METAL, '#a4a9b1'); ctx.fill(); ctx.restore(); ctx.strokeStyle = LINE; ctx.lineWidth = 1.2 * o.px; ctx.stroke(); }
    if (o.sel?.size) { ctx.strokeStyle = '#0a84ff'; ctx.lineWidth = 2.4 * o.px; for (const p of v.parts) if (o.sel.has(p.id)) { trace(ctx, p.hull || outline(p)); ctx.stroke(); } }
  }
  /** Which of its nozzles blow, for a push that way (in the craft's axes): away from where it goes. */
  const jetsOf = (p, J) => { if (!J) return null; const s = p.flip ? -1 : 1, out = []; if (J[1] > 0.05) out.push([0, -1]); if (J[1] < -0.05) out.push([0, 1]); if (J[0] * s < -0.05) out.push([1, 0]); if (J[2]) { const up = J[2] * (p.x - (J[3] || 0)) > 0; out.push([0, up ? -1 : 1]); } return out.length ? out : null; };

  /* ================= ready designs, and the workshop's shelves ================= */
  const PRESETS = {
    two: ['Two stages', 'cone d=3.7; sat m=15 d=3.4; sep; tank d=3.7 f=93; engine kind=kerovac; sep; tank d=3.7 f=396; engine kind=kero n=9; fins'],
    crew: ['With a crew, and back', 'chute A=1100; capsule d=3.7 m=6; shield d=3.7; sep; tank d=3.7 f=93; engine kind=kerovac; sep; tank d=3.7 f=396; engine kind=kero n=9; fins'],
    reuse: ['First stage comes back', 'cone d=3.7; sat m=8 d=3.4; sep; tank d=3.7 f=93; engine kind=kerovac; sep; tank d=3.7 f=396; engine kind=kero n=9; legs keep=9'],
    boost: ['With side boosters', 'cone d=5; sat m=10 d=4.6; sep; tank d=5 f=40; engine kind=hydro; sep; tank d=5.4 f=170; engine kind=hydrobig; boost n=2 kind=solid d=3 f=240 s=130'],
    moon: ['Moon rocket', 'chute A=1500; capsule d=3.9 m=6; shield d=3.9; sep; tank d=3.9 f=18; engine kind=lander n=2; sep; sat m=15 d=5; tank d=6.6 f=109; engine kind=hydro; sep; tank d=10.1 f=443; engine kind=hydro n=5; sep; tank d=10.1 f=2160; engine kind=giant n=5; fins'],
    small: ['Small, for small satellites', 'cone d=1.2; sat m=0.2 d=1; sep; tank d=1.2 f=2.05; engine kind=smallvac; sep; tank d=1.2 f=9.25; engine kind=small n=9'],
    lander: ['Lander', 'capsule d=3.6 m=2.4; tank d=3.6 f=9; engine kind=lander; legs'],
    heavy: ['Three cores side by side', 'fairing d=5.2; sat m=30 d=4.2; sep; tank d=3.7 f=107; engine kind=kerovac; sep; tank d=3.7 f=411; engine kind=kero n=9; boost n=2 kind=liquid d=3.7 f=411 s=150; fins'],
    ship: ['Giant of steel', 'cone d=9; rcs; sat m=80 d=8 kind=module; tank d=9 f=1200 skin=steel; engine kind=methvac n=6; sep; grid; tank d=9 f=3400 skin=steel; engine kind=methane n=33'],
    explorer: ['Nuclear explorer', 'fairing d=4.6; probe d=1.6; solar; sat m=4 d=2.6 kind=scope; sep; rcs; tank d=4.2 f=12 skin=black; engine kind=nuclear; sep; tank d=3.7 f=93; engine kind=kerovac; sep; tank d=3.7 f=396; engine kind=kero n=9; fins'],
    single: ['One stage', 'cone d=3.7; sat m=1 d=3.4; tank d=3.7 f=396; engine kind=kero n=9; fins'],
  };
  const E_ = (kind, n = 1) => ['engine', { kind, n }];
  const SHELF = {
    Command: [['capsule', { w: 3.7 }], ['capsule', { w: 2.4 }], ['control', {}], ['control', { w: 3.7, h: 0.4 }]],
    Tanks: [['tank', { w: 1.2, h: 3 }], ['tank', { w: 2.4, h: 4 }], ['tank', { w: 3.7, h: 8 }], ['tank', { w: 5, h: 12, skin: 'orange' }], ['tank', { w: 9, h: 20, skin: 'steel' }]],
    'Rocket engines': [...['kero', 'methane', 'hydrobig', 'giant', 'spike', 'small', 'kerovac', 'methvac', 'hydro', 'nuclear', 'lander', 'smallvac', 'ion'].map((k) => E_(k)), E_('kero', 9)],
    Boosters: [['srb', { w: 2.5, h: 20 }], ['srb', { w: 1.2, h: 8, t: 60 }], ['ssep', {}]],
    'Stages and landing': [['sep', { w: 3.7 }], ['ssep', {}], ['chute', {}], ['schute', {}], ['shield', {}], ['legs', {}], ['wheel', {}]],
    'In the air': [['cone', { w: 3.7, h: 5 }], ['cone', { w: 2.5, h: 3.2, shape: 'cone' }], ['cone', { w: 2.5, h: 1.4, shape: 'round' }], ['cone', { w: 2.5, h: 3.4, shape: 'slant' }], ['adapter', {}], ['fairing', {}], ['fairing', { shape: 'cone' }], ['fairing', { shape: 'round', h: 6 }], ['fins', {}], ['grid', {}]],
    'In space': [['dock', {}], ['rcs', {}], ['solar', {}], ['sat', { w: 3, h: 2.6 }], ['sat', { w: 2.6, h: 4.2, kind: 'scope' }], ['sat', { w: 4.2, h: 5.6, kind: 'module' }], ['sat', { w: 2.8, h: 1.6, kind: 'rover' }], ['truss', {}]],
  };
  const design = (p) => (p.which === 'own' ? p.design : (PRESETS[p.which] || PRESETS.two)[1]);
  return { ENGINES, ITEMS, PRESETS, SHELF, ACTS, SIZE, MOST, G0, RAD, fresh, read, write, build, crafts, craftOf, clone, settle, weigh, mass, length, widest, outline, joints, pack, unpack, facing, joined, joinAll, groupsOf, portOf, turn, holds, usable, pump, fed, lit, engine, push, burn, lasts, act, fire, part, due, suggest, advice, phases, plan, flow, mach, canopy, area, draw, drawPart, put, layered, trace, bunch, design };
})();
