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

  // rockets: what they weigh and can do, against Tsiolkovsky and by hand
  { const v = Rocketry.build(Rocketry.read('sat m=10 d=3; sep; tank d=3 f=50; engine kind=kerovac; sep; tank d=3.7 f=300; engine kind=kero n=9')), L = Rocketry.phases(v), up = 10e3 + 0.015 * 9 * 1e3 + 50e3 * 1.05 + 550, all = up + 0.015 * 9 * 1e3 + 300e3 * 1.05 + 9 * 470; near('a rocket’s mass (t)', Rocketry.mass(v) / 1e3, all / 1e3, 2e-3); near('its first stage’s speed change (km/s)', L[0].dv / 1e3, 311 * 9.80665e-3 * Math.log(all / (all - 300e3)), 2e-3); near('three stages (the payload alone is one)', v.st.length, 3, 0); }
  for (const [which, h] of [['two', 250], ['boost', 300], ['small', 300], ['moon', 185], ['crew', 200], ['reuse', 220], ['heavy', 250], ['ship', 250], ['explorer', 400]]) {
    w = make([['E', 'planet', 0, 0], ['R', 'rocket', 0, -6.4, { which, h }]]); const r = w.els.get('R'); w.tol = 1e-8; go(w, 1100); const o = w.orbit(r), lo = (o.near - 6371e3) / 1e3, hi = (o.far - 6371e3) / 1e3, log = (w.happened || []).map((q) => q.what).join(' ');
    console.log(`${r.phase === 'orbit' && !w.errors.length && Math.abs(lo - h) < h * 0.15 && Math.abs(hi - h) < h * 0.15 ? 'ok   ' : 'BAD  '}${which}: ${r.phase} after ${(r.orbitAt || 0).toFixed(0)} s, ${lo.toFixed(0)} × ${hi.toFixed(0)} km, ${(r.dv / 1e3).toFixed(2)} km/s, stage ${r.veh.i + 1} of ${r.veh.st.length}, ${(Rocketry.now(r.veh).fuel / 1e3).toFixed(1)} t left, nose ${(r.qmax / 1e3).toFixed(0)} kPa; ${log} ${w.errors.map((e) => e.msg)}`);
    if (which === 'heavy' || which === 'explorer') console.log(`${/open_/.test(log) && !r.veh.st.some((s) => s.shell) && w.move.every((o) => Number.isFinite(o.X + o.VY)) ? 'ok   ' : 'BAD  '}…its fairing has opened`);
    { const u = make([['E', 'planet', 0, 0], ['R', 'rocket', 0, -6.4, { which: 'heavy' }]]), q = u.els.get('R'); if (which === 'heavy') { while (u.t < 400 && !u.shedding.some((o) => o.of.shell)) go(u, 1); go(u, 2); const H = u.shedding.filter((o) => o.of.shell), far = H.map((o) => Math.hypot(o.X - q.X, o.Y - q.Y)); console.log(`${H.length === 2 && far.every((d) => d > 1 && d < 600) ? 'ok   ' : 'BAD  '}…both halves fly beside it: ${far.map((d) => d.toFixed(0))} m`); } }
    if (which === 'reuse') { const d = w.small.find((e) => e.from); go(w, 400); console.log(`${d && d.landed && d.touch < 9 ? 'ok   ' : 'BAD  '}…its first stage stands again: ${d ? `${d.phase}, touched down at ${(d.touch || 0).toFixed(1)} m/s, ${(Rocketry.now(d.veh).fuel / 1e3).toFixed(1)} t left` : 'none'}`); }
  }
  w = make([['E', 'planet', 0, 0], ['R', 'rocket', 0, -6.4, { which: 'single' }]]); go(w, 2500); console.log(`${w.errors.length ? 'ok   ' : 'BAD  '}one stage is not enough: ${w.errors.map((e) => e.msg)}`);
  // landings: on the Moon with an engine, on the Earth with a shield and a parachute
  w = make([['M', 'moon', 0, 0], ['R', 'rocket', 18.4, 0, { which: 'lander', pilot: 'land', start: 'orbit' }]], { unit: 1e5 }); { const r = w.els.get('R'); go(w, 9000); console.log(`${r.landed ? 'ok   ' : 'BAD  '}down on the Moon by itself: ${r.phase} at ${(r.touch || 0).toFixed(1)} m/s after ${w.t.toFixed(0)} s, ${(Rocketry.now(r.veh).fuel / 1e3).toFixed(2)} t left ${w.errors.map((e) => e.msg)}`); }
  w = make([['E', 'planet', 0, 0], ['R', 'rocket', 6.571, 0, { which: 'own', design: 'chute A=1100; capsule d=3.7 m=6; shield d=3.7; sep; tank d=3.7 f=3; engine kind=lander', pilot: 'land', start: 'orbit' }]]); { const r = w.els.get('R'); let g = 0; w.onStep = () => { g = Math.max(g, r.felt); }; go(w, 7000); console.log(`${r.landed ? 'ok   ' : 'BAD  '}home from orbit under a parachute: ${r.phase} at ${(r.touch || 0).toFixed(1)} m/s, at most ${(g / 9.81).toFixed(1)} g ${w.errors.map((e) => e.msg)}`); }
  w = make([['E', 'planet', 0, 0], ['R', 'rocket', 6.571, 0, { which: 'own', design: 'chute A=1100; capsule d=3.7 m=6; sep; tank d=3.7 f=3; engine kind=lander', pilot: 'land', start: 'orbit' }]]); go(w, 7000); console.log(`${w.errors.some((e) => /burned/.test(e.msg)) ? 'ok   ' : 'BAD  '}…without a heat shield: ${w.errors.map((e) => e.msg)}`);
  // by hand
  w = make([['E', 'planet', 0, 0], ['R', 'rocket', 0, -6.4, { which: 'two', pilot: 'hand' }]]); { const r = w.els.get('R'); go(w, 5); const stood = r.phase === 'pad'; w.stage(r); go(w, 20); const h = w.sight(r).h, F = Rocketry.now(r.veh).Fs, m = 534e3; console.log(`${stood && h > 300 && h < 3000 ? 'ok   ' : 'BAD  '}by hand: waits, then lifts off: ${h.toFixed(0)} m high after 20 s (thrust to weight ${(F / m / 9.81).toFixed(2)})`); r.turnTo = -1; go(w, 2); r.turnTo = 0; r.hold = ''; const th = r.th; go(w, 0.1); console.log(`${Math.abs(th - Math.PI / 2) > 0.05 ? 'ok   ' : 'BAD  '}it turns when told to: ${((th * 180) / Math.PI).toFixed(0)}°`); w.stage(r); w.stage(r); console.log(`${r.veh.i === 2 && w.shedding.length === 2 ? 'ok   ' : 'BAD  '}two stages let go by hand, ${w.shedding.length} pieces fall`); go(w, 200); console.log(`${w.shedding.every((d) => d.down || d.gone) ? 'ok   ' : 'BAD  '}…and come down`); }
  // held at L1 of the Earth and the Moon, for half a year, with next to nothing
  { const u = 1e7, mu = 0.0123 / 1.0123, x = 38.44 * lagrange(mu)[0]; w = make([['E', 'planet', 0, 0], ['M', 'moon', 38.44, 0], ['K', 'craft', x, 0, { start: 'along', keep: true }]], { unit: u }); const [e, m, k] = ['E', 'M', 'K'].map((q) => w.els.get(q)); let off = 0; for (let i = 0; i < 60; i++) { go(w, 3 * DAY); const d = Math.hypot(m.X - e.X, m.Y - e.Y), a = ((k.X - e.X) * (m.X - e.X) + (k.Y - e.Y) * (m.Y - e.Y)) / d / d, b = Math.abs((k.X - e.X) * (m.Y - e.Y) - (k.Y - e.Y) * (m.X - e.X)) / d / d; off = Math.max(off, Math.abs(a - x / 38.44), b); } console.log(`${off < 0.003 && k.nudge < 1e-4 ? 'ok   ' : 'BAD  '}locked between the Earth and the Moon for 180 days: never off by more than ${(off * 100).toFixed(3)} % of their distance, with a push of ${k.nudge.toExponential(1)} m/s²`); }
  // air brakes
  w = make([['E', 'planet', 0, 0], ['K', 'craft', 6.371 + 0.12, 0, { am: 0.01 }]]); go(w, 5400 * 3); console.log(`${w.els.get('K').down || val(w, 'K', 'h') < 118 ? 'ok   ' : 'BAD  '}the air brings down what flies too low (${val(w, 'K', 'h').toFixed(1)} km)`);
  near('a plan is written and read', readPlan(writePlan(readPlan('t 3600 f 2.46; far c; ahead P2 44.3 b 2.9'))).length, 3, 0);
}
{ // the same flight from outside and turning along; a wreck stays on the ground that turns; time slows down for a launch
  const K = KINDS.space, make = (name, more = {}) => { const b = EXAMPLES.find((e) => e.name === name).build(); return new K.World({ kind: 'space', settings: K.settings({ ...b.settings, ...more }), components: b.components.filter((c) => c.type !== 'text').map((c) => ({ ...c, name: c.id, props: { ...defaultProps(c.type), ...c.props } })) }); };
  const say = (ok, t) => console.log(`${ok ? 'ok   ' : 'BAD  '}${t}`), A = make('Lagrange points'), B = make('Lagrange points', { outside: false }); for (const w of [A, B]) { w.budget = 1e4; w.advance(5 * 86400); }
  const a = A.els.get('l4'), b = B.els.get('l4'), far = (T) => { let m = 0; for (let i = 0; i < T.length; i += 2) m = Math.max(m, Math.hypot(T[i] - T[0], T[i + 1] - T[1])); return m; };
  say(Math.hypot(a.X - b.X, a.Y - b.Y) < 1 && far(a.trail) > 20 && far(b.trail) < 5 && far(a.trail2) < 5, `from outside L4 goes round (${far(a.trail).toFixed(1)} steps), turning along it stays (${far(b.trail).toFixed(1)})`);
  const w = make('Fly it yourself'), r = w.els.get('r'); w.budget = 1e4; w.stage(r); w.advance(5); r.veh.thr = 0; for (let i = 0; i < 400 && !r.boom; i++) w.advance(0.25); const at = () => { const P = r.boom.on; return Math.atan2(r.Y - P.Y, r.X - P.X) - r.boom.a - w.turnRate(P) * (w.t - r.boom.t); }; w.advance(60); say(r.boom && Math.abs(at()) * 6.4e6 < 1 && w.sight(r).gv < 0.1, `a wreck stays where it fell: ${(Math.abs(at()) * 6.4e6).toFixed(2)} m after a minute`);
  const m = make('Launch, then to the Moon'); m.paced = true; m.budget = 1e4; say(m.pace() === 3 && m.advance(10800) < 1 && m.pace() === 3, 'a launch runs at 3 seconds a second'); let wall = 0; while (m.els.get('r').phase !== 'orbit' && wall < 400) { m.advance(Math.min(10800, m.pace()) / 60); wall += 1 / 60; } say(wall > 40 && wall < 150 && m.pace() === Infinity, `into orbit in ${wall.toFixed(0)} s of watching`);
}
