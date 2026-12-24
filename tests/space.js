// Space against celestial mechanics' formulas, and against numbers everybody can look up.
{
  const near = (name, got, want, tol = 1e-3) => { const off = Math.abs(got - want) / (Math.abs(want) || 1); console.log(`${off <= tol && Number.isFinite(got) ? 'ok   ' : 'BAD  '}${name}: ${+got.toPrecision(7)} (${+want.toPrecision(7)})`); };
  const { readPlan, writePlan, lagrange, AU } = KINDS.space, DAY = 86400, G = 6.6743e-11;
  const make = (list, settings = {}) => new KINDS.space.World({ kind: 'space', settings: { ...KINDS.space.settings({ trails: false, paths: false, ...settings }) }, components: list.map(([id, type, x, y, props = {}]) => ({ id, name: id, type, x, y, q: [], props: { ...defaultProps(type), ...props } })) });
  const go = (w, T) => { w.budget = 60000; const t0 = performance.now(); let d = 0; while (d < T * (1 - 1e-12) && performance.now() - t0 < 30000) d += w.advance(T - d); return d; };
  const val = (w, id, k) => { const e = w.els.get(id); return TYPES[e.c.type].measures.find((m) => m.key === k).get(e, w); };

  // the Earth around the Sun, the Moon around the Earth
  let w = make([['S', 'star', 0, 0], ['E', 'planet', 10, 0], ['M', 'moon', 10 + 3844e5 / (AU / 10), 0, { which: 'moon' }]], { unit: AU / 10 });
  near('the Earth’s speed (km/s)', val(w, 'E', 'v'), 29.785, 2e-3); near('a year (days)', val(w, 'E', 'T') / DAY, 365.25, 2e-3); near('the Moon’s month (days)', val(w, 'M', 'T') / DAY, 27.28, 5e-3);
  { const e = w.els.get('E'), s = w.els.get('S'), a0 = Math.atan2(e.Y - s.Y, e.X - s.X); go(w, 365.25 * DAY); near('once around in a year (°)', 360 + ((Math.atan2(e.Y - s.Y, e.X - s.X) - a0) * 180) / Math.PI, 360, 5e-3); }
  near('the Moon is still with it (km)', val(w, 'M', 'd'), 384400, 0.03);

  // energy and angular momentum of an eccentric orbit, and where it comes back to
  w = make([['E', 'planet', 0, 0, { start: 'still' }], ['K', 'craft', 7, 0, { start: 'orbit', e: 0.7 }]]);
  { const k = w.els.get('K'), T = val(w, 'K', 'T'), o = w.orbit(k), x = k.X; near('the period of an ellipse (s)', T, 2 * Math.PI * Math.sqrt((7e6 / 0.3) ** 3 / (G * 5.9722e24)), 1e-6); go(w, 20 * T); const q = w.orbit(k); near('the energy after 20 rounds', q.a, o.a, 1e-6); near('back where it was (m)', k.X, x, 1e-3); near('nearest stays (km)', q.near, o.near, 1e-6); }

  // Hohmann: from 300 km to the geostationary orbit
  { const r1 = 6671, r2 = 42164, mu = G * 5.9722e24 / 1e9, d1 = Math.sqrt((2 * mu * r2) / (r1 * (r1 + r2))) - Math.sqrt(mu / r1), d2 = Math.sqrt(mu / r2) - Math.sqrt((2 * mu * r1) / (r2 * (r1 + r2)));
    w = make([['E', 'planet', 0, 0], ['K', 'craft', 6.671, 0, { plan: `t 1000 f ${d1}; far c` }]]); go(w, 1000 + 7 * 3600);
    near('Hohmann: the height reached (km)', val(w, 'K', 'h'), r2 - 6371, 1e-3); near('Hohmann: a circle again', 1 + val(w, 'K', 'e'), 1, 1e-3); near('Hohmann: the whole speed change (km/s)', val(w, 'K', 'dv'), d1 + d2, 1e-3);
    // the same with an engine that takes its time, and fuel that is used
    w = make([['E', 'planet', 0, 0], ['K', 'craft', 6.671, 0, { plan: `t 0 f 1`, ideal: false, dry: 5, fuel: 10, isp: 320, thrust: 100 }]]); go(w, 1000);
    near('the rocket equation: fuel left (t)', val(w, 'K', 'fuel'), 15 * Math.exp(-1000 / (320 * 9.80665)) - 5, 1e-3); }
  // it waits for a body
  { w = make([['S', 'star', 0, 0], ['M', 'planet', 0, -15.24, { which: 'mars' }], ['K', 'craft', 10, 0, { plan: 'ahead M 44.3 f 2.94; near b 0' }]], { unit: AU / 10 }); const k = w.els.get('K'), m = w.els.get('M'); let least = Infinity, t = 0; w.onStep = () => { const d = Math.hypot(k.X - m.X, k.Y - m.Y); if (d < least) { least = d; t = w.t; } }; go(w, 1000 * DAY); console.log(`${least < 4e9 ? 'ok   ' : 'BAD  '}to Mars: passes it at ${(least / 1e9).toFixed(2)} million km after ${(t / DAY).toFixed(0)} days`); }

  // Lagrange points: L1 and L2 of the Sun and the Earth lie 1.5 million km from it
  { const m = 5.9722e24 / 1.98847e30, [a, b, c] = lagrange(m / (1 + m)); near('L1 (million km from the Earth)', (1 - a) * AU / 1e9, 1.4915, 3e-3); near('L2', (b - 1) * AU / 1e9, 1.5015, 3e-3); near('L3', -c, 1, 1e-5); }
  // a Trojan stays at L4, more than 20 rounds
  w = make([['S', 'star', 0, 0], ['J', 'planet', 52, 0, { which: 'jupiter' }], ['K', 'craft', 52 * Math.cos(Math.PI / 3), -52 * Math.sin(Math.PI / 3), { start: 'along' }]], { unit: AU / 10 });
  { const [s, j, k] = ['S', 'J', 'K'].map((q) => w.els.get(q)), ang = () => { let a = Math.atan2(k.Y - s.Y, k.X - s.X) - Math.atan2(j.Y - s.Y, j.X - s.X); a = (a * 180) / Math.PI; return ((a % 360) + 360) % 360; }; near('L4 lies 60° ahead', ang(), 60, 1e-6); let off = 0; for (let i = 0; i < 60; i++) { go(w, 4332 * DAY / 3); off = Math.max(off, Math.abs(ang() - 60)); } console.log(`${off < 3 ? 'ok   ' : 'BAD  '}a Trojan stays within ${off.toFixed(2)}° of L4 for 20 rounds`); }

  // Einstein: Mercury's 43 seconds of arc in a century
  { const turn = (gr) => { const v = make([['S', 'star', 0, 0, { start: 'still' }], ['M', 'planet', 3.0749, 0, { which: 'mercury', e: 0.2056 }]], { unit: AU / 10, gr }); v.tol = 1e-13; go(v, 88 * DAY * 20); const e = v.els.get('M'); return v.orbit(e).w; }; near('Mercury’s perihelion, seconds of arc in a century', ((turn(true) - turn(false)) * 180 / Math.PI * 3600) / (88 * 20 / 36525), 43, 0.03); }

  // two equal stars around each other: each half of the speed
  w = make([['A', 'star', -5, 0], ['B', 'star', 5, 0]], { unit: AU / 10 });
  near('twin stars: they keep apart (AU)', (go(w, 700 * DAY), Math.hypot(w.els.get('A').X - w.els.get('B').X, w.els.get('A').Y - w.els.get('B').Y) / AU), 1, 1e-5); near('…their middle stays', 1 + (w.els.get('A').X + w.els.get('B').X) / AU, 1, 1e-7);
  // bodies that meet become one
  w = make([['A', 'planet', 0, 0], ['B', 'planet', 40, 0, { start: 'speed', v: 0 }]]); go(w, 3 * DAY); near('two planets that fall together: the mass', w.els.get('A').m, 2 * 5.9722e24, 1e-9);

  // launches
  for (const [which, h] of [['falcon', 250], ['saturn', 185], ['small', 300]]) {
    w = make([['E', 'planet', 0, 0], ['R', 'rocket', 0, -6.4, { which, h }]]); const r = w.els.get('R'); w.tol = 1e-8; go(w, 1500); const o = w.orbit(r);
    console.log(`${r.phase === 'orbit' && !w.errors.length && Math.abs((o.near - 6371e3) / 1e3 - h) < h * 0.16 && Math.abs((o.far - 6371e3) / 1e3 - h) < h * 0.16 ? 'ok   ' : 'BAD  '}${which}: ${r.phase} after ${(r.orbitAt || 0).toFixed(0)} s, ${((o.near - 6371e3) / 1e3).toFixed(0)} × ${((o.far - 6371e3) / 1e3).toFixed(0)} km, speed change ${(r.dv / 1e3).toFixed(2)} km/s, stage ${r.stage + 1}, fuel left ${(r.fuel.at(-1) / 1e3).toFixed(1)} t, greatest pressure ${(r.qmax / 1e3).toFixed(0)} kPa ${w.errors.map((e) => e.msg)}`);
  }
  w = make([['E', 'planet', 0, 0], ['R', 'rocket', 0, -6.4, { which: 'single' }]]); go(w, 2000); console.log(`${w.errors.length ? 'ok   ' : 'BAD  '}one stage is not enough: ${w.errors.map((e) => e.msg)}`);
  // air brakes
  w = make([['E', 'planet', 0, 0], ['K', 'craft', 6.371 + 0.12, 0, { am: 0.01 }]]); go(w, 5400 * 3); console.log(`${w.els.get('K').down || val(w, 'K', 'h') < 118 ? 'ok   ' : 'BAD  '}the air brings down what flies too low (${val(w, 'K', 'h').toFixed(1)} km)`);
  near('a plan is written and read', readPlan(writePlan(readPlan('t 3600 f 2.46; far c; ahead P2 44.3 b 2.9'))).length, 3, 0);
}
