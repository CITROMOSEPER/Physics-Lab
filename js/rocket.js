'use strict';
// Rockets, made of parts: what the parts are, how a design is written ("capsule d=3.7 m=6; sep; tank d=3.7 f=92; engine kind=kerovac n=1; …", from the top
// down), what each stage weighs and can do, and how it is drawn. js/space.js flies them, js/flight.js has the view from beside them, js/workshop.js the workshop.
// Everything here is in metres and tonnes as it is typed, and in kilograms and newtons in a vehicle.

const Rocketry = (() => {
  const G0 = 9.80665;
  /* engine: name, thrust at the ground and in space (kN), specific impulse at the ground and in space (s), mass (t), width and length (m), its fuels' density (t/m³) */
  const ENGINES = {
    kero: ['Kerosene engine', 845, 914, 282, 311, 0.47, 0.95, 1.6, 1.03], kerovac: ['Kerosene engine for space', 280, 981, 100, 348, 0.55, 2.4, 3.2, 1.03], giant: ['Giant kerosene engine', 6770, 7770, 263, 304, 8.4, 3.4, 5.6, 1.03],
    hydro: ['Hydrogen engine for space', 486, 1033, 200, 421, 1.8, 2, 3.2, 0.36], hydrobig: ['Large hydrogen engine', 1860, 2279, 366, 452, 3.5, 2.3, 4, 0.36],
    methane: ['Methane engine', 2260, 2420, 327, 350, 1.6, 1.3, 3.1, 0.83], methvac: ['Methane engine for space', 1100, 2530, 150, 375, 1.9, 2.4, 4.4, 0.83], spike: ['Aerospike engine', 909, 1184, 339, 436, 3.4, 3.2, 1.7, 0.36], nuclear: ['Nuclear engine for space', 60, 334, 150, 825, 8.5, 2.6, 6.2, 0.07],
    small: ['Small engine', 21, 25, 303, 330, 0.035, 0.3, 0.6, 1.0], smallvac: ['Small engine for space', 8, 25.8, 105, 343, 0.04, 0.75, 1, 1.0], lander: ['Lander engine', 12, 45, 85, 311, 0.18, 1.4, 1.8, 1.15],
  };
  const engineNames = Object.fromEntries(Object.entries(ENGINES).map(([k, v]) => [k, v[0]]));
  const D = (d) => ({ key: 'd', label: 'Diameter', unit: 'm', def: d, min: 0.2, max: 20 }), num = (key, label, unit, def, min, max, o = {}) => ({ key, label, unit, def, min, max, ...o });
  const SKINS = { white: 'White', orange: 'Orange foam', steel: 'Bare steel', black: 'Black', checks: 'Checkered', stripes: 'Striped' }, LOADS = { sat: 'Satellite', scope: 'Telescope', rover: 'Rover', module: 'Station module' };
  /* Fixed to the side of what they are on: they take up no length. */
  const FLAT = new Set(['fins', 'legs', 'boost', 'rcs', 'solar', 'grid']), INSIDE = new Set(['sat', 'probe', 'solar', 'rcs', 'truss', 'adapter', 'capsule']);
  const area = (d) => (Math.PI * d * d) / 4;
  /* part: name, what it is for, values, mass (t), length (m); in: the group in the workshop */
  const ITEMS = {
    chute: { in: 'Top', name: 'Parachute', desc: 'Opens low in the air and lets things down gently', props: [num('A', 'Area', 'm²', 1000, 5, 20000)], mass: (p) => 0.05 + p.A * 0.0003, len: (p) => 0.35 + Math.sqrt(p.A) * 0.012, wide: (p) => Math.min(2, 0.5 + Math.sqrt(p.A) * 0.03) },
    cone: { in: 'Top', name: 'Nose cone', desc: 'Cuts through the air: much less resistance than a flat top', props: [D(3.7)], mass: (p) => 0.035 * p.d * p.d, len: (p) => 1.35 * p.d },
    capsule: { in: 'Top', name: 'Crew capsule', desc: 'Where the crew sits. It turns by itself, also without an engine', props: [D(3.7), num('m', 'Mass', 't', 6, 0.2, 200)], mass: (p) => p.m, len: (p) => 0.9 * p.d },
    sat: { in: 'Top', name: 'Payload', desc: 'What is to be brought up: a satellite, a rover, a lander', props: [num('m', 'Mass', 't', 5, 0.001, 1000), D(3), { key: 'kind', label: 'Which', type: 'select', options: Object.keys(LOADS), names: LOADS, def: 'sat' }], mass: (p) => p.m, len: (p) => Math.min(4 * p.d, Math.max(0.6 * p.d, p.m / (0.18 * area(p.d)))) },
    probe: { in: 'Top', name: 'Probe core', desc: 'Steers a rocket without a crew: small and light', props: [D(1.6)], mass: (p) => 0.06 + 0.04 * p.d * p.d, len: (p) => 0.4 * p.d },
    fairing: { in: 'Top', name: 'Fairing', desc: 'Covers the payload beneath it in the air. High up, where there is none, its halves drop off by themselves', props: [D(4)], mass: (p) => 0.012 * Math.PI * p.d * (p.d + (p.cover || p.d)), len: (p) => 1.15 * p.d },
    solar: { in: 'Structure', name: 'Solar panels', desc: 'Unfold in space', props: [], mass: (p) => 0.012 * p.d * p.d + 0.03, len: () => 0 },
    rcs: { in: 'Structure', name: 'Steering jets', desc: 'Small jets at the sides: it turns twice as briskly, also without an engine', props: [], mass: (p) => 0.012 * p.d * p.d + 0.04, len: () => 0 },
    grid: { in: 'Structure', name: 'Grid fins', desc: 'Keep a stage upright and slow it down as it falls back through the air', props: [], mass: (p) => 0.03 * p.d * p.d, len: () => 0 },
    adapter: { in: 'Structure', name: 'Adapter', desc: 'Joins a wide part to a narrow one', props: [{ ...D(5), label: 'Diameter below' }, { key: 't', label: 'Diameter above', unit: 'm', def: 3.7, min: 0.2, max: 20 }], mass: (p) => 0.012 * (p.d + p.t) * (p.d + p.t) * 0.5, len: (p) => Math.max(0.5, Math.abs(p.d - p.t) * 0.9) },
    truss: { in: 'Structure', name: 'Lattice', desc: 'A light frame that keeps two parts apart', props: [D(2), num('l', 'Length', 'm', 4, 0.3, 60)], mass: (p) => 0.02 * p.d * p.l, len: (p) => p.l },
    shield: { in: 'Structure', name: 'Heat shield', desc: 'Takes the heat of coming back, when it goes first', props: [D(3.7)], mass: (p) => 0.055 * p.d * p.d, len: (p) => 0.07 * p.d },
    sep: { in: 'Structure', name: 'Separator', desc: 'Everything beneath it is a stage of its own, and drops off here', props: [], mass: (p) => 0.015 * p.d * p.d, len: () => 0.35 },
    tank: { in: 'Structure', name: 'Fuel tank', desc: 'Feeds the engines beneath it in its stage. How long it is, its fuel says', props: [D(3.7), num('f', 'Fuel', 't', 100, 0.01, 1e4), { key: 'skin', label: 'Finish', type: 'select', options: Object.keys(SKINS), names: SKINS, def: 'white' }], mass: (p) => p.f * (p.rho < 0.1 ? 0.13 : p.rho < 0.6 ? 0.09 : 0.05), len: (p) => Math.max(0.3, p.f / ((p.rho || 1.03) * area(p.d))) },
    engine: { in: 'Engines and boosters', name: 'Engine', desc: 'Pushes. The ones for space have large bells and are weak at the ground', props: [{ key: 'kind', label: 'Which', type: 'select', options: Object.keys(ENGINES), names: engineNames, def: 'kero' }, num('n', 'How many', '', 1, 1, 40, { type: 'int' })], mass: (p) => p.n * ENGINES[p.kind][5], len: (p) => ENGINES[p.kind][7] },
    boost: { in: 'Engines and boosters', name: 'Side boosters', desc: 'Help at the start, and drop off when they are empty', props: [num('n', 'How many', '', 2, 1, 8, { type: 'int' }), { key: 'kind', label: 'Which', type: 'select', options: ['solid', 'liquid'], names: { solid: 'Solid fuel', liquid: 'Liquid fuel' }, def: 'solid' }, D(2.5), num('f', 'Fuel, each', 't', 150, 0.01, 5000), num('s', 'Burns for', 's', 120, 5, 600)], mass: (p) => p.n * p.f * (p.kind === 'solid' ? 0.13 : 0.07), len: () => 0 },
    fins: { in: 'Structure', name: 'Fins', desc: 'Keep the nose in front in the air', props: [], mass: (p) => 0.02 * p.d * p.d, len: () => 0 },
    legs: { in: 'Structure', name: 'Landing legs', desc: 'For standing on again. A stage that keeps some fuel for it comes down by itself after it has separated', props: [num('keep', 'Fuel kept for landing', '%', 0, 0, 60)], mass: (p) => 0.06 * p.d * p.d, len: () => 0 },
  };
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

  const MOST = 40;
  /** A design's text -> its parts from the top down; what makes no sense is left out. Never more than data. */
  function read(text) {
    const out = [];
    for (const one of String(text || '').split(/[;\n]/)) {
      const w = one.trim().split(/\s+/), T = Object.hasOwn(ITEMS, w[0]) ? ITEMS[w[0]] : null; if (!T) continue; if (out.length >= MOST) break;
      const it = { k: w[0] }; for (const p of T.props) it[p.key] = p.def;
      for (const q of w.slice(1)) { const [key, v] = q.split('='), p = T.props.find((o) => o.key === key); if (!p || v === undefined) continue; if (p.type === 'select') { if (p.options.includes(v)) it[key] = v; } else if (Number.isFinite(+v)) it[key] = clamp(p.type === 'int' ? Math.round(+v) : +v, p.min, p.max); }
      out.push(it);
    }
    return out;
  }
  const write = (items) => items.map((it) => [it.k, ...ITEMS[it.k].props.filter((p) => it[p.key] !== p.def).map((p) => `${p.key}=${typeof it[p.key] === 'number' ? +it[p.key].toPrecision(6) : it[p.key]}`)].join(' ')).join('; ');

  /** A vehicle from its parts: its stages, the first to burn first. Lengths from each stage's own bottom. */
  function build(items) {
    const st = []; let cur = null; const L = items.map((it) => ({ ...it }));
    // from the bottom up: a separator closes the stage beneath it
    const open = () => { cur = { items: [], dry: 0, fuel: 0, cap: 0, len: 0, d: 0, Fs: 0, Fv: 0, flow: 0, n: 0, boost: null, legs: false, keep: 0, fins: false, chute: 0, shield: false, capsule: false, cone: false, lit: false, probe: false, rcs: false, solar: false, grid: false, shell: null }; st.push(cur); };
    let rho = 1.03, wide = 3; open();
    for (let i = L.length - 1; i >= 0; i--) { const it = L[i]; if (it.k === 'engine') rho = ENGINES[it.kind][8]; if (it.k === 'sep') rho = 1.03; it.rho = rho; }
    const near = (i) => { for (let r = 1; r < L.length; r++) for (const j of [i - r, i + r]) if (L[j] && ITEMS[L[j].k].props.some((p) => p.key === 'd') && L[j].k !== 'boost') return L[j].d; return 3; };
    L.forEach((it, i) => { if (it.d === undefined || it.k === 'boost') it.w = near(i); if (it.d === undefined) it.d = it.w; });
    for (let i = L.length - 1; i >= 0; i--) {
      const it = L[i], T = ITEMS[it.k], len = T.len(it); void wide;
      if (it.k === 'fairing') { let y = cur.len, w = it.d; for (let q = cur.items.length - 1; q >= 0 && INSIDE.has(cur.items[q].k); q--) { y = Math.min(y, cur.items[q].at); w = Math.max(w, (cur.items[q].t || 0) * 1.05, (FLAT.has(cur.items[q].k) ? 0 : cur.items[q].d) * 1.05); } it.cover = cur.len - y; it.w = w; cur.shell = { y0: y, y1: cur.len, nose: len, d: w, m: T.mass(it) * 1000, from: i }; }
      const m = it.k === 'fairing' ? 0 : T.mass(it) * 1000;
      it.at = ['rcs', 'solar', 'grid'].includes(it.k) ? Math.max(0, cur.len - it.d * (it.k === 'solar' ? 0.9 : 0.5)) : cur.len; it.len = len; it.from = i; cur.items.push(it); cur.len += len; cur.dry += m; cur.d = Math.max(cur.d, it.k === 'chute' || it.k === 'boost' ? 0 : Math.max(it.d, it.t || 0));
      if (it.k === 'tank') { cur.fuel += it.f * 1000; cur.cap += it.f * 1000; }
      else if (it.k === 'engine') { const E = ENGINES[it.kind]; cur.Fs += it.n * E[1] * 1000; cur.Fv += it.n * E[2] * 1000; cur.flow += (it.n * E[2] * 1000) / (E[4] * G0); cur.n += it.n; }
      else if (it.k === 'boost') { const s = it.kind === 'solid' ? [242, 268] : [282, 311], flow = (it.f * 1000) / it.s, b = (cur.boost ||= { n: 0, dry: 0, fuel: 0, cap: 0, Fs: 0, Fv: 0, flow: 0, it, one: 0 }); b.n += it.n; b.dry += m; b.fuel += it.n * it.f * 1000; b.cap = b.fuel; b.Fs += it.n * flow * s[0] * G0; b.Fv += it.n * flow * s[1] * G0; b.flow += it.n * flow; b.one = Math.max(b.one, (it.f / (1.6 * area(it.d))) + 1.6 * it.d); }
      else if (it.k === 'legs') { cur.legs = true; cur.keep = Math.max(cur.keep, it.keep / 100); } else if (it.k === 'fins') cur.fins = true; else if (it.k === 'chute') cur.chute += it.A; else if (it.k === 'shield') cur.shield = true; else if (it.k === 'capsule') cur.capsule = true; else if (it.k === 'cone') cur.cone = true; else if (['probe', 'rcs', 'solar', 'grid'].includes(it.k)) cur[it.k] = true;
      if (it.k === 'sep' && i > 0) open();
    }
    for (const s of st) if (!s.d) s.d = 1;
    // a separator has a fairing: from the stage beneath, up around the engines of the one above, as wide as each of them there
    st.forEach((s, j) => {
      const u = st[j + 1], wide_ = (list) => list.find((q) => ['tank', 'sat', 'capsule', 'shield', 'cone'].includes(q.k))?.d; if (!u) return; let h = 0; for (const q of u.items) { if (q.k === 'engine') h = Math.max(h, q.at + q.len); else if (q.len > 0) break; }
      const low = wide_([...s.items].reverse()) || wide_(u.items) || s.d, top = wide_(u.items) || low; s.fair = { h, low, top }; for (const q of s.items) if (q.k === 'sep') { q.low = low; q.top = h ? low : top; }
    });
    return { st, i: 0, thr: 0, open: 0, armed: false };
  }
  const clone = (v) => (v ? { ...v, st: v.st.map((s) => ({ ...s, boost: s.boost && { ...s.boost } })) } : v);
  const now = (v) => v.st[v.i] || null;
  const mass = (v) => { let m = 0; for (let j = v.i; j < v.st.length; j++) { const s = v.st[j]; m += s.dry + s.fuel + (s.boost ? s.boost.dry + s.boost.fuel : 0) + (s.shell ? s.shell.m : 0); } return m; };
  /** The fairing of a stage is gone: what was above it comes down onto what it covered. */
  const bare = (s) => { const f = s.shell; if (!f) return; const at = s.items.find((q) => q.k === 'fairing'); s.items = s.items.filter((q) => q !== at).map((q) => (q.at > f.y1 - 1e-9 && s.items.indexOf(q) > s.items.indexOf(at) ? { ...q, at: q.at - f.nose } : q)); s.len -= f.nose; s.shell = null; };
  const length = (v) => { let l = 0; for (let j = v.i; j < v.st.length; j++) l += v.st[j].len; return l; };
  /** What a stage may still burn: not what it keeps for its landing (alone, it may). */
  const usable = (v, s) => Math.max(0, s.fuel - (v.alone || v.st.length <= v.i + 1 ? 0 : s.keep * s.cap));
  /** Thrust (N) and flow (kg/s) now; pr: the air's pressure against the Earth's at the ground. */
  function push(v, pr) {
    const s = now(v); if (!s) return [0, 0, 0]; let F = 0, f = 0, fb = 0; const p = Math.max(0, pr);
    if (s.lit && v.thr > 0 && usable(v, s) > 0) { F += Math.max(0, s.Fv - (s.Fv - s.Fs) * p) * v.thr; f += s.flow * v.thr; }
    if (s.boost && s.boost.on && s.boost.fuel > 0) { F += Math.max(0, s.boost.Fv - (s.boost.Fv - s.boost.Fs) * p); fb = s.boost.flow; }
    return [F, f, fb];
  }
  /** What is still to burn, one after the other, in space: { stage, F (N), ve (m/s), fuel, m0 (kg, at its start), t (s), dv, boost }. */
  function phases(v) {
    const out = []; let m = mass(v);
    for (let j = v.i; j < v.st.length; j++) {
      const s = v.st[j], b = s.boost, last = v.alone || j === v.st.length - 1, keep = last ? 0 : s.keep * s.cap; let fuel = Math.max(0, s.fuel - keep);
      if (b) { if (b.fuel > 0) { const t = b.fuel / b.flow, own = Math.min(fuel, s.flow * t), F = b.Fv + (own > 0 ? s.Fv : 0), burnt = b.fuel + own, ve = F / (burnt / t); out.push({ stage: j, F, Fs: b.Fs + (own > 0 ? s.Fs : 0), ve, fuel: burnt, m0: m, t, dv: ve * Math.log(m / (m - burnt)), boost: true }); fuel -= own; m -= burnt; } m -= b.dry; }
      if (fuel > 0 && s.Fv > 0) { const ve = s.Fv / s.flow; out.push({ stage: j, F: s.Fv, Fs: s.Fs, ve, fuel, m0: m, t: fuel / s.flow, dv: ve * Math.log(m / (m - fuel)), boost: false }); }
      m -= fuel + s.dry + keep + (s.shell ? s.shell.m : 0);
    }
    return out;
  }
  /** Cd·A (m²): along its nose, across it, or bottom first. aoa: between its nose and where it goes. */
  function drag(v, aoa) { const s = now(v), top = v.st[v.st.length - 1]; if (!s) return 1; let d = 0; for (let j = v.i; j < v.st.length; j++) d = Math.max(d, v.st[j].d); const A = area(d) + (s.boost ? s.boost.n * area(s.boost.it.d) : 0), c = Math.cos(aoa), nose = top.cone || top.capsule || top.shell ? 0.3 : 0.75, grid = s.grid && c < 0 ? 0.6 * d * d * -c : 0, side = Math.sin(aoa) ** 2 * length(v) * d; return A * (c > 0 ? nose * c + 0.1 : 1.25 * -c + 0.1) + side * 0.9 + grid + (v.open === 1 ? 1.5 * (v.full ?? 1) ** 3 * v.st.slice(v.i).reduce((q, o) => q + o.chute, 0) : 0); }

  /* ================= drawing: metres, y up from its bottom ================= */
  const METAL = '#e9ebee', DARK = '#3a3d42', LINE = '#5c6066';
  const shade = (ctx, w, a, b) => { const q = ctx.createLinearGradient(-w, 0, w, 0); q.addColorStop(0, b); q.addColorStop(0.35, a); q.addColorStop(1, b); return q; };
  /** One bell of an engine, its top at y. */
  const bell = (ctx, x, y, w, l, lw) => { ctx.beginPath(); ctx.moveTo(x - w * 0.16, y); ctx.quadraticCurveTo(x - w * 0.22, y - l * 0.45, x - w / 2, y - l); ctx.lineTo(x + w / 2, y - l); ctx.quadraticCurveTo(x + w * 0.22, y - l * 0.45, x + w * 0.16, y); ctx.closePath(); ctx.fillStyle = shade(ctx, w / 2, '#8b8f96', DARK); ctx.fill(); ctx.strokeStyle = LINE; ctx.lineWidth = lw; ctx.stroke(); };
  const flame = (ctx, x, y, w, F, pr, lw, seed) => { const flick = 1 + 0.12 * Math.sin(performance.now() / 31 + seed * 2.1), l = w * (3 + 5 * Math.sqrt(F)) * flick * (1 + 0.6 * (1 - Math.min(1, pr))), s = w * (0.5 + 0.9 * (1 - Math.min(1, pr))); const q = ctx.createLinearGradient(0, y, 0, y - l); q.addColorStop(0, 'rgba(255,250,220,0.95)'); q.addColorStop(0.25, 'rgba(255,196,60,0.85)'); q.addColorStop(0.6, 'rgba(255,110,20,0.45)'); q.addColorStop(1, 'rgba(255,90,0,0)'); ctx.beginPath(); ctx.moveTo(x - w * 0.42, y); ctx.quadraticCurveTo(x - s, y - l * 0.45, x, y - l); ctx.quadraticCurveTo(x + s, y - l * 0.45, x + w * 0.42, y); ctx.fillStyle = q; ctx.fill(); void lw; };
  /** Draws one stage. o: { px (metres in a pixel), color, thr (0…1), boostOn, pr, legs (out?), chute (0…1), sel (a part's number in the design) } */
  function drawStage(ctx, s, o) {
    const lw = 1.2 * o.px, w0 = s.d / 2, box = (x, y, w, h, fill) => { ctx.beginPath(); ctx.rect(x - w / 2, y, w, h); ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = LINE; ctx.lineWidth = lw; ctx.stroke(); };
    const spread = (n, d, w) => { const m = Math.min(n, 5); return Array.from({ length: m }, (_, i) => (m === 1 ? 0 : ((i / (m - 1)) - 0.5) * Math.max(0, d - w * 0.7))); };
    const last = [...s.items].filter((q) => q.k === 'engine');
    if (s.boost) for (const side of [-1, 1]) {
      const b = s.boost, d = b.it.d, l = b.one - 1.6 * d, x = side * (w0 + d / 2 + 0.1), n = Math.ceil(b.n / 2); if (b.n === 1 && side > 0) break;
      for (let k = n - 1; k >= 0; k--) { const X = x + side * k * d * 0.55; if (b.on && b.fuel > 0) flame(ctx, X, 0.3, d * 0.8, 0.8, o.pr ?? 1, lw, side + k); bell(ctx, X, 0.9 * d, d * 0.8, 0.9 * d, lw); box(X, 0.8 * d, d, l, shade(ctx, d / 2, METAL, '#b9bdc4')); ctx.beginPath(); ctx.moveTo(X - d / 2, 0.8 * d + l); ctx.quadraticCurveTo(X - d * 0.4, 0.8 * d + l + d * 0.7, X, 0.8 * d + l + d * 1.1); ctx.quadraticCurveTo(X + d * 0.4, 0.8 * d + l + d * 0.7, X + d / 2, 0.8 * d + l); ctx.fillStyle = o.color; ctx.fill(); ctx.strokeStyle = LINE; ctx.stroke(); }
    }
    for (const it of s.items) {
      const d = it.d, y = it.at, h = it.len, sel = o.sel === it.from; ctx.lineWidth = lw; ctx.strokeStyle = LINE;
      if (it.k === 'engine') { const E = ENGINES[it.kind], w = Math.min(E[6], (d * 1.25) / Math.min(it.n, 5) * (it.n > 1 ? 1.15 : 1)); spread(it.n, d, w).forEach((x, i) => { if (o.thr > 0 && it === last[0]) flame(ctx, x, y + 0.05 * h, w, o.thr, o.pr ?? 1, lw, i); bell(ctx, x, y + h, w, h, lw); }); }
      else if (it.k === 'tank') { skin(ctx, it, y, d, h, box); ctx.fillStyle = o.color; ctx.globalAlpha = 0.9; ctx.fillRect(-d / 2, y + h * 0.9, d, Math.min(h * 0.08, d * 0.25)); ctx.globalAlpha = 1; if (o.fuel) { const f = s.cap ? s.fuel / s.cap : 0; ctx.fillStyle = 'rgba(10,132,255,0.28)'; ctx.fillRect(-d / 2, y, d, h * f); } }
      else if (it.k === 'sep') { const a = (it.low || d) / 2, b = (it.top || d) / 2; ctx.beginPath(); ctx.moveTo(-a, y); ctx.lineTo(-b, y + h); ctx.lineTo(b, y + h); ctx.lineTo(a, y); ctx.closePath(); ctx.fillStyle = DARK; ctx.fill(); ctx.stroke(); }
      else if (it.k === 'shield') { ctx.beginPath(); ctx.moveTo(-d / 2, y + h); ctx.quadraticCurveTo(0, y - h * 0.9, d / 2, y + h); ctx.closePath(); ctx.fillStyle = '#5a3a26'; ctx.fill(); ctx.stroke(); }
      else if (it.k === 'capsule') { ctx.beginPath(); ctx.moveTo(-d / 2, y); ctx.lineTo(-d * 0.2, y + h); ctx.lineTo(d * 0.2, y + h); ctx.lineTo(d / 2, y); ctx.closePath(); ctx.fillStyle = shade(ctx, d / 2, '#f4f5f7', '#a9adb4'); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.arc(0, y + h * 0.48, d * 0.09, 0, 7); ctx.fillStyle = '#17324d'; ctx.fill(); ctx.stroke(); }
      else if (it.k === 'cone') { ctx.beginPath(); ctx.moveTo(-d / 2, y); ctx.quadraticCurveTo(-d * 0.42, y + h * 0.68, 0, y + h); ctx.quadraticCurveTo(d * 0.42, y + h * 0.68, d / 2, y); ctx.closePath(); ctx.fillStyle = shade(ctx, d / 2, METAL, '#b9bdc4'); ctx.fill(); ctx.stroke(); }
      else if (it.k === 'sat' && it.kind && it.kind !== 'sat') load(ctx, it, y, d, h, box, lw);
      else if (it.k === 'sat') { box(0, y, d * 0.94, h, shade(ctx, d / 2, '#f3d98a', '#b08a2c')); ctx.beginPath(); ctx.moveTo(-d * 0.47, y); ctx.lineTo(d * 0.47, y + h); ctx.moveTo(d * 0.47, y); ctx.lineTo(-d * 0.47, y + h); ctx.globalAlpha = 0.35; ctx.stroke(); ctx.globalAlpha = 1; }
      else if (it.k === 'chute') { const w = ITEMS.chute.wide(it); if (!(o.chute > 0)) { ctx.beginPath(); ctx.moveTo(-w / 2, y); ctx.quadraticCurveTo(-w * 0.45, y + h * 1.5, 0, y + h); ctx.quadraticCurveTo(w * 0.45, y + h * 1.5, w / 2, y); ctx.closePath(); ctx.fillStyle = '#ff9500'; ctx.fill(); ctx.stroke(); } else { const R = Math.sqrt(it.A / Math.PI) * 0.75 * o.chute, H = R * 2.4, top = y + H; ctx.beginPath(); for (const t of [-1, -0.5, 0, 0.5, 1]) { ctx.moveTo(0, y); ctx.lineTo(R * t, top); } ctx.strokeStyle = LINE; ctx.lineWidth = lw * 0.7; ctx.stroke(); for (let i = 0; i < 6; i++) { ctx.beginPath(); const a = Math.PI * (1 - i / 6), b = Math.PI * (1 - (i + 1) / 6); ctx.moveTo(0, top); ctx.lineTo(R * Math.cos(a), top + R * 0.75 * Math.sin(a)); ctx.quadraticCurveTo(R * 1.08 * Math.cos((a + b) / 2), top + R * 0.82 * Math.sin((a + b) / 2), R * Math.cos(b), top + R * 0.75 * Math.sin(b)); ctx.closePath(); ctx.fillStyle = i % 2 ? '#f5f5f7' : '#ff6a1c'; ctx.fill(); ctx.lineWidth = lw; ctx.stroke(); } } }
      else if (it.k === 'fins') for (const k of [-1, 1]) { ctx.beginPath(); ctx.moveTo(k * d / 2, y + d * 1.1); ctx.lineTo(k * d * 0.95, y + d * 0.15); ctx.lineTo(k * d * 0.95, y - d * 0.05); ctx.lineTo(k * d / 2, y + d * 0.1); ctx.closePath(); ctx.fillStyle = o.color; ctx.fill(); ctx.stroke(); }
      else if (it.k === 'legs') for (const k of [-1, 1]) { ctx.lineWidth = Math.max(lw * 1.6, d * 0.05); ctx.strokeStyle = DARK; ctx.beginPath(); if (o.legs) { ctx.moveTo(k * d / 2, y + d * 0.9); ctx.lineTo(k * d * 1.15, 0); ctx.moveTo(k * d / 2, y + d * 0.25); ctx.lineTo(k * d * 1.02, d * 0.17); ctx.moveTo(k * d * 0.95, 0); ctx.lineTo(k * d * 1.35, 0); } else { ctx.moveTo(k * d * 0.56, y); ctx.lineTo(k * d * 0.56, y + d * 1.2); } ctx.stroke(); }
      else if (it.k === 'probe') { box(0, y, d, h, shade(ctx, d / 2, '#4b5058', '#24272c')); ctx.fillStyle = '#e0b64a'; ctx.fillRect(-d / 2, y + h * 0.4, d, h * 0.2); ctx.beginPath(); ctx.arc(0, y + h / 2, h * 0.16, 0, 7); ctx.fillStyle = '#35c4ff'; ctx.fill(); }
      else if (it.k === 'adapter') { ctx.beginPath(); ctx.moveTo(-d / 2, y); ctx.lineTo(-it.t / 2, y + h); ctx.lineTo(it.t / 2, y + h); ctx.lineTo(d / 2, y); ctx.closePath(); ctx.fillStyle = shade(ctx, Math.max(d, it.t) / 2, METAL, '#aab0b8'); ctx.fill(); ctx.stroke(); }
      else if (it.k === 'truss') { const n = Math.max(1, Math.round(h / d)); ctx.lineWidth = Math.max(lw, d * 0.035); ctx.strokeStyle = '#8b929b'; ctx.beginPath(); for (const k of [-0.42, 0.42]) { ctx.moveTo(k * d, y); ctx.lineTo(k * d, y + h); } for (let i = 0; i < n; i++) { const a = y + (h * i) / n, b = y + (h * (i + 1)) / n; ctx.moveTo(-0.42 * d, a); ctx.lineTo(0.42 * d, b); ctx.moveTo(0.42 * d, a); ctx.lineTo(-0.42 * d, b); ctx.moveTo(-0.42 * d, a); ctx.lineTo(0.42 * d, a); } ctx.moveTo(-0.42 * d, y + h); ctx.lineTo(0.42 * d, y + h); ctx.stroke(); }
      else if (it.k === 'solar') { const out = (o.pr ?? 1) < 1e-3 && !s.shell, w = d * 0.42, n = out ? 4 : 1; for (const k of [-1, 1]) for (let i = 0; i < n; i++) { const x = k * (d / 2 + (out ? 0.35 * d + i * w * 1.05 + w / 2 : 0.06 * d)), W = out ? w : d * 0.09, H = d * 0.85; if (out && !i) { ctx.beginPath(); ctx.moveTo(k * d / 2, y + H / 2); ctx.lineTo(x, y + H / 2); ctx.stroke(); } box(x, y, W, H, '#1d4f9e'); if (out) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + H); ctx.moveTo(x - W / 2, y + H / 2); ctx.lineTo(x + W / 2, y + H / 2); ctx.strokeStyle = 'rgba(170,205,255,0.6)'; ctx.stroke(); ctx.strokeStyle = LINE; } } }
      else if (it.k === 'rcs') for (const k of [-1, 1]) { const q = d * 0.09; box(k * (d / 2 + q * 0.5), y + d * 0.12, q, q * 1.8, '#c9cdd3'); for (const u of [-1, 1]) { ctx.beginPath(); ctx.moveTo(k * (d / 2 + q * 0.3), y + d * 0.12 + q * 0.9 + u * q * 0.9); ctx.lineTo(k * (d / 2 + q * 0.1), y + d * 0.12 + q * 0.9 + u * q * 1.7); ctx.lineTo(k * (d / 2 + q * 0.9), y + d * 0.12 + q * 0.9 + u * q * 1.7); ctx.closePath(); ctx.fillStyle = DARK; ctx.fill(); } }
      else if (it.k === 'grid') for (const k of [-1, 1]) { const W = d * 0.42, H = d * 0.3, x = k * (d / 2 + W / 2 + d * 0.03), Y = y + d * 0.1; box(x, Y, W, H, 'rgba(90,96,104,0.35)'); ctx.beginPath(); for (let i = 1; i < 4; i++) { ctx.moveTo(x - W / 2 + (W * i) / 4, Y); ctx.lineTo(x - W / 2 + (W * i) / 4, Y + H); } for (let i = 1; i < 3; i++) { ctx.moveTo(x - W / 2, Y + (H * i) / 3); ctx.lineTo(x + W / 2, Y + (H * i) / 3); } ctx.strokeStyle = DARK; ctx.stroke(); ctx.strokeStyle = LINE; }
      else if (it.k === 'half') ogive(ctx, it.d, it.at, it.at + it.len - it.nose, it.nose, it.side, '#eef0f3', '#b4b9c1', lw);
      if (sel && it.k !== 'fairing') { ctx.lineWidth = 2.4 * o.px; ctx.strokeStyle = '#0a84ff'; const hh = Math.max(h, d * (FLAT.has(it.k) ? (it.k === 'fins' || it.k === 'legs' ? 1.1 : it.k === 'solar' ? 0.85 : 0.45) : 0.05)), ww = it.k === 'boost' ? s.d + 2.6 * s.boost.it.d : FLAT.has(it.k) ? d * (it.k === 'solar' || it.k === 'rcs' ? 1.35 : 2) : Math.max(d, it.t || 0) * 1.05; ctx.strokeRect(-ww / 2, y - 1.5 * o.px, ww, (it.k === 'boost' ? s.boost.one : hh) + 3 * o.px); }
    }
  }
  /** A tank's finish. */
  function skin(ctx, it, y, d, h, box) {
    const [a, b] = { orange: ['#e08a3c', '#a85a1c'], steel: ['#dfe4ea', '#7f8790'], black: ['#4a4f57', '#1f2226'] }[it.skin] || [METAL, '#bfc3c9']; box(0, y, d, h, shade(ctx, d / 2, a, b)); if (it.skin !== 'checks' && it.skin !== 'stripes' && it.skin !== 'steel') return; ctx.save(); ctx.beginPath(); ctx.rect(-d / 2, y, d, h); ctx.clip();
    if (it.skin === 'steel') { ctx.beginPath(); for (let q = y + d * 0.4; q < y + h; q += d * 0.4) { ctx.moveTo(-d / 2, q); ctx.lineTo(d / 2, q); } ctx.globalAlpha = 0.3; ctx.stroke(); } else { ctx.fillStyle = 'rgba(30,33,38,0.88)'; if (it.skin === 'checks') { ctx.fillRect(-d / 2, y + h * 0.55, d / 2, h * 0.17); ctx.fillRect(0, y + h * 0.72, d / 2, h * 0.17); ctx.fillRect(-d / 2, y + h * 0.08, d / 2, h * 0.2); } else for (const k of [-0.32, 0, 0.32]) ctx.fillRect(k * d - d * 0.06, y, d * 0.12, h); } ctx.restore();
  }
  /** What else can be the payload. */
  function load(ctx, it, y, d, h, box, lw) {
    if (it.kind === 'scope') { box(0, y, d * 0.94, h * 0.3, shade(ctx, d / 2, '#f3d98a', '#b08a2c')); box(0, y + h * 0.3, d * 0.8, h * 0.66, shade(ctx, d / 2, '#eef1f5', '#8d949d')); box(0, y + h * 0.96, d * 0.84, h * 0.04, DARK); ctx.beginPath(); ctx.moveTo(-d * 0.4, y + h * 0.62); ctx.lineTo(d * 0.4, y + h * 0.62); ctx.stroke(); }
    else if (it.kind === 'rover') { const r = Math.min(h * 0.2, d * 0.15); box(0, y + r * 1.5, d * 0.72, h * 0.3, '#e9ebee'); box(0, y + r * 1.5 + h * 0.3, d * 0.86, h * 0.07, '#1d4f9e'); box(d * 0.22, y + r * 1.5 + h * 0.37, d * 0.05, h * 0.22, '#8b929b'); box(d * 0.22, y + r * 1.5 + h * 0.56, d * 0.18, h * 0.1, DARK); for (const k of [-0.32, 0, 0.32]) { ctx.beginPath(); ctx.arc(k * d, y + r, r, 0, 7); ctx.fillStyle = DARK; ctx.fill(); ctx.beginPath(); ctx.arc(k * d, y + r, r * 0.45, 0, 7); ctx.fillStyle = '#aab0b8'; ctx.fill(); } }
    else { box(0, y, d * 0.94, h, shade(ctx, d / 2, '#f4f5f7', '#a9adb4')); for (const q of [0.08, 0.9]) box(0, y + h * q, d * 0.98, h * 0.03, '#c3c8cf'); for (const k of [-0.25, 0, 0.25]) { ctx.beginPath(); ctx.arc(k * d, y + h * 0.5, d * 0.06, 0, 7); ctx.fillStyle = '#17324d'; ctx.fill(); ctx.stroke(); } } void lw;
  }
  /** A fairing, or (side −1 or 1) one half of it. */
  function ogive(ctx, d, y0, y1, nose, side, a, b, lw) {
    const w = d / 2, L = side > 0 ? 0 : -w, R = side < 0 ? 0 : w; ctx.beginPath(); ctx.moveTo(L, y0); ctx.lineTo(R, y0); if (R) { ctx.lineTo(w, y1); ctx.quadraticCurveTo(w * 0.86, y1 + nose * 0.72, 0, y1 + nose); } else ctx.lineTo(0, y1 + nose); if (L) { ctx.quadraticCurveTo(-w * 0.86, y1 + nose * 0.72, -w, y1); } ctx.closePath(); ctx.fillStyle = shade(ctx, w, a, b); ctx.fill(); ctx.strokeStyle = LINE; ctx.lineWidth = lw; ctx.stroke();
  }
  /** The whole of what is still together, standing on its bottom. */
  function draw(ctx, v, o) { let y = 0; for (let j = v.i; j < v.st.length; j++) { const s = v.st[j]; ctx.save(); ctx.translate(0, y); drawStage(ctx, s, { ...o, thr: j === v.i && s.lit && usable(v, s) > 0 ? v.thr : 0, legs: o.legs && j === v.i, chute: v.open === 1 ? o.chute ?? 1 : 0 }); ctx.restore(); y += s.len; }
    y = 0; for (let j = v.i; j < v.st.length; j++) { const s = v.st[j]; y += s.len; if (s.fair?.h > 0) fairing(ctx, s.fair, y, o); }
    y = 0; for (let j = v.i; j < v.st.length; j++) { const s = v.st[j], f = s.shell; if (f) { ctx.save(); ctx.globalAlpha *= o.see ? 0.42 : 1; ogive(ctx, f.d, y + f.y0, y + f.y1, f.nose, 0, '#f1f3f6', '#b4b9c1', 1.2 * o.px); ctx.beginPath(); ctx.moveTo(0, y + f.y0); ctx.lineTo(0, y + f.y1 + f.nose); ctx.globalAlpha *= 0.5; ctx.stroke(); ctx.restore(); ctx.fillStyle = o.color; ctx.fillRect(-f.d / 2, y + f.y1 - f.d * 0.12, f.d, f.d * 0.07); if (o.sel === f.from) { ctx.strokeStyle = '#0a84ff'; ctx.lineWidth = 2.4 * o.px; ctx.strokeRect(-f.d / 2, y + f.y0, f.d, f.y1 - f.y0 + f.nose); } } y += s.len; } }
  /** The see-through skirt around the engines above a separator. */
  function fairing(ctx, f, y, o) {
    const a = f.low / 2, b = f.top / 2; ctx.beginPath(); ctx.moveTo(-a, y); ctx.lineTo(-b, y + f.h); ctx.lineTo(b, y + f.h); ctx.lineTo(a, y); ctx.closePath(); ctx.save(); ctx.globalAlpha *= 0.62; ctx.fillStyle = shade(ctx, Math.max(a, b), METAL, '#a4a9b1'); ctx.fill(); ctx.restore(); ctx.strokeStyle = LINE; ctx.lineWidth = 1.2 * o.px; ctx.stroke();
  }
  const widest = (v) => Math.max(...v.st.slice(v.i).map((s) => Math.max(s.d, s.shell?.d || 0) + (s.boost ? 2 * s.boost.it.d * (1 + 0.55 * (Math.ceil(s.boost.n / 2) - 1)) : 0)), 1);
  /* What lies on the workshop's shelves: ready parts, [the part, its values]. */
  const SHELF = {
    Command: [['capsule', { d: 3.7, m: 6 }], ['capsule', { d: 2.4, m: 1.4 }], ['capsule', { d: 5, m: 10 }], ['probe', { d: 1.6 }], ['rcs', {}]],
    Payload: [['sat', { m: 5, d: 3 }], ['sat', { m: 4, d: 2.6, kind: 'scope' }], ['sat', { m: 1.5, d: 2.8, kind: 'rover' }], ['sat', { m: 14, d: 4.2, kind: 'module' }], ['fairing', { d: 4.4 }], ['cone', { d: 3.7 }], ['solar', {}]],
    Tanks: [['tank', { d: 1.2, f: 4 }], ['tank', { d: 2.4, f: 20 }], ['tank', { d: 3.7, f: 100 }], ['tank', { d: 5, f: 250, skin: 'orange' }], ['tank', { d: 9, f: 1200, skin: 'steel' }], ['adapter', { d: 5, t: 3.7 }], ['truss', { d: 2, l: 4 }]],
    'Rocket engines': [...['kero', 'methane', 'hydrobig', 'giant', 'spike', 'small', 'kerovac', 'methvac', 'hydro', 'nuclear', 'lander', 'smallvac'].map((kind) => ['engine', { kind, n: 1 }]), ['engine', { kind: 'kero', n: 9 }]],
    Boosters: [['boost', { n: 2, kind: 'solid', d: 2.5, f: 150, s: 120 }], ['boost', { n: 2, kind: 'solid', d: 1.2, f: 20, s: 60 }], ['boost', { n: 4, kind: 'liquid', d: 2.6, f: 90, s: 118 }]],
    'Stages and landing': [['sep', {}], ['chute', { A: 1000 }], ['shield', { d: 3.7 }], ['legs', { keep: 0 }], ['fins', {}], ['grid', {}]],
  };
  return { SHELF, FLAT, bare, ENGINES, ITEMS, PRESETS, G0, read, write, build, clone, now, mass, length, usable, push, phases, drag, draw, drawStage, widest, design: (p) => (p.which === 'own' ? p.design : (PRESETS[p.which] || PRESETS.two)[1]) };
})();
