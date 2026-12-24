// Thermodynamics against its formulas.
{
  const near = (name, got, want, tol = 1e-3) => { const off = Math.abs(got - want) / (Math.abs(want) || 1); console.log(`${off <= tol && Number.isFinite(got) ? 'ok   ' : 'BAD  '}${name}: ${+(+got).toPrecision(7)} (${+want.toPrecision(7)})`); };
  const K = KINDS.thermo, R = 8.314462618, K0 = 273.15;
  const make = (list, settings = {}) => new K.World({ kind: 'thermo', settings: { rate: 1, ...K.settings(settings), ...settings }, components: list.map(([id, type, x, y, props = {}, q]) => ({ id, name: id, type, x, y, q: q ? [q] : (TYPES[type].pts || []).map((p) => p.slice()), props: { ...defaultProps(type), ...props } })) });
  const go = (w, T) => { w.budget = 60000; const t0 = performance.now(); let d = 0; while (d < T * (1 - 1e-12) && performance.now() - t0 < 20000) { const g = w.advance(T - d); if (!(g > 0)) break; d += g; } return d; };
  const val = (w, id, k) => { const e = w.els.get(id); return TYPES[e.c.type].measures.find((m) => m.key === k).get(e, w); };

  // gases
  let w = make([['g', 'gas', 0, 0, { how: 'crank', V: 1, Vmax: 1, r: 8, rpm: 30, gas: 'ar' }]]); go(w, 1);
  near('squeezed to an eighth: argon’s temperature (K)', val(w, 'g', 'T') + K0, 293.15 * 8 ** (2 / 3), 1e-6); near('…its pressure (kPa)', val(w, 'g', 'p'), 101.325 * 8 ** (5 / 3), 1e-6); near('…work put in is its energy (J)', -val(w, 'g', 'W'), 1.5 * 101.325 * (8 ** (2 / 3) - 1), 1e-6); near('…no entropy', 1 + val(w, 'g', 'S'), 1, 1e-9);
  w = make([['g', 'gas', 0, 0, { m: 0, V: 1, Vmax: 3 }], ['h', 'heater', 0, 0, { P: 10 }]]); go(w, 10); near('heated under the air’s pressure: ΔT (K)', val(w, 'g', 'T') - 20, 100 / (3.5 * R * (101.325 / R / 293.15)), 3e-3); near('…the heat (J)', val(w, 'g', 'Q'), 100, 1e-3); near('…2/7 of it is work', val(w, 'g', 'W'), 200 / 7, 0.01);
  w = make([['g', 'gas', 0, 0, { m: 0, V: 1, Vmax: 3 }], ['h', 'heater', 0, 0, { P: 10 }]], { rate: 100 }); go(w, 10); near('…and the same when it runs fast', val(w, 'g', 'T') - 20, 100 / (3.5 * R * (101.325 / R / 293.15)), 3e-3);
  // Rüchardt: a piston swings on a gas: γ from its period
  { w = make([['g', 'gas', 0, 0, { m: 0.5, A: 5, V: 5, Vmax: 6, fric: 0, off: 1 }]]); const e = w.els.get('g'), P = 101325 + (0.5 * 9.80665) / 5e-4, T = 2 * Math.PI * Math.sqrt((0.5 * 5e-3) / (1.4 * P * 25e-8)); let up = [], was = 0; for (let i = 0; i < 8000 && up.length < 4; i++) { go(w, 1e-3); if (was < 0 && e.vx >= 0) up.push(w.t); was = e.vx; } near('Rüchardt’s swinging piston: its period (s)', (up[3] - up[0]) / 3, T, 0.004); }
  // tanks
  w = make([['a', 'tank', 0, 0, { p: 400, V: 10 }], ['b', 'tank', 10, 0, { p: 100, V: 10 }], ['v', 'pipe', 1, 0, { a: 50 }, [8, 0]]]); { const U0 = val(w, 'a', 'U') + val(w, 'b', 'U'); go(w, 30); near('two tanks: the same pressure (kPa)', val(w, 'a', 'p'), 250, 2e-3); near('…', val(w, 'b', 'p'), 250, 2e-3); near('…the energy stays', val(w, 'a', 'U') + val(w, 'b', 'U'), U0, 1e-9); console.log(`${val(w, 'a', 'T') < 0 && val(w, 'b', 'T') > 40 && val(w, 'a', 'S') + val(w, 'b', 'S') > 0 ? 'ok   ' : 'BAD  '}the emptied one is cold (${val(w, 'a', 'T').toFixed(1)} °C), the filled one warm (${val(w, 'b', 'T').toFixed(1)} °C), entropy +${(val(w, 'a', 'S') + val(w, 'b', 'S')).toFixed(3)} J/K`); }
  { // the temperature left behind: reversible expansion of what stays
    w = make([['a', 'tank', 0, 0, { p: 1000, V: 10 }], ['v', 'pipe', 1, 0, { a: 20 }, [8, 0]]]); while (val(w, 'a', 'p') > 300 && w.t < 60) go(w, 0.02); near('let out into the air: what stays cools as if squeezed out (K)', val(w, 'a', 'T') + K0, 293.15 * (val(w, 'a', 'p') / 1000) ** (2 / 7), 3e-3); }
  // a pinhole: choked flow, air 0.0404·p·A/√T
  w = make([['a', 'tank', 0, 0, { p: 1000, V: 1000 }], ['v', 'pipe', 1, 0, { a: 10 }, [8, 0]]]); go(w, 0.01); near('as fast as sound in the hole (g/s)', val(w, 'v', 'f'), 0.8 * 0.040418 * 1e6 * 10e-6 / Math.sqrt(293.15) * 1000, 3e-3);

  // cycles
  const cyc = (o) => K.cycleOf({ ...defaultProps('engine'), ...o });
  near('Otto, r = 9', cyc({ cycle: 'otto', r: 9 }).eff, 1 - 9 ** -0.4, 1e-3); near('Carnot', cyc({ cycle: 'carnot', r: 60, T3: 400 }).eff, 1 - 298.15 / 673.15, 1e-3); near('Stirling with a regenerator is as good', cyc({ cycle: 'stirling', r: 4, T3: 600 }).eff, 1 - 298.15 / 873.15, 1e-3);
  near('Stirling without', cyc({ cycle: 'stirling', r: 4, T3: 600, reg: 0, gas: 'he' }).eff, (575 * Math.log(4)) / (873.15 * Math.log(4) + 1.5 * 575), 1e-3); near('Brayton, 10 to 1', cyc({ cycle: 'brayton', r: 10, T3: 1100 }).eff, 1 - 10 ** (-2 / 7), 1e-3);
  { const r = 18, T1 = 298.15, T2 = T1 * r ** 0.4, T3 = 2273.15, a = T3 / T2; near('Diesel, r = 18', cyc({ cycle: 'diesel', r, T3: 2000 }).eff, 1 - (a ** 1.4 - 1) / (1.4 * r ** 0.4 * (a - 1)), 1e-3); }
  for (const k of ['otto', 'diesel', 'atkinson', 'carnot', 'stirling', 'brayton']) { const c = cyc({ cycle: k, r: k === 'carnot' ? 400 : 10, T3: k === 'carnot' ? 600 : 2200 }); console.log(`${!c.error && Math.abs(c.W - (c.Qin - c.Qout)) < 2e-3 * c.W && c.eff < c.carnot + 1e-3 ? 'ok   ' : 'BAD  '}${k}: ${(100 * c.eff).toFixed(1)} % of at most ${(100 * c.carnot).toFixed(1)} %, and it closes ${c.error}`); }

  // heat
  w = make([['i', 'bath', 0, 0, { T: 20 }], ['a', 'hlink', 1, 0, { kind: 'flow', h: 8, A: 10 }, [4, 0]], ['w1', 'hwall', 5, 0, { what: 'brick', d: 25, A: 10 }, [2, 0]], ['w2', 'hwall', 7, 0, { what: 'eps', d: 10, A: 10 }, [2, 0]], ['b', 'hlink', 9, 0, { kind: 'flow', h: 25, A: 10 }, [3, 0]], ['o', 'bath', 13, 0, { T: -10 }]], { rate: 3600 }); go(w, 40 * 86400);
  { const U = 1 / (1 / 8 + 0.25 / 0.77 + 0.1 / 0.035 + 1 / 25); near('through an insulated wall (W)', val(w, 'a', 'Q'), U * 10 * 30, 1e-3); near('…as much comes out', val(w, 'b', 'Q'), U * 10 * 30, 1e-3); near('…between its layers (°C)', val(w, 'w1', 'T2'), 20 - U * 30 * (1 / 8 + 0.25 / 0.77), 2e-3); }
  w = make([['m', 'tmass', 0, 0, { what: 'steel', m: 2, T: 100 }], ['a', 'hlink', 0, 0, { kind: 'touch', G: 4 }, [6, 0]]], { rate: 60 }); go(w, 230); near('Newton’s cooling after one time constant (°C)', val(w, 'm', 'T'), 20 + 80 / Math.E, 2e-3);
  w = make([['m', 'tmass', 0, 0, { what: 'water', m: 0.5, T: -20 }], ['h', 'heater', 0, 0, { P: 1000 }]]); go(w, 21 + 167); near('ice, warmed and melted (°C)', 1 + val(w, 'm', 'T'), 1, 1e-6); go(w, 209.3); near('…then boiling (°C)', val(w, 'm', 'T'), 100, 1e-3); go(w, 1128.5 / 2); near('…half of it steam (%)', val(w, 'm', 'st'), 50, 5e-3);
  w = make([['a', 'tmass', 0, 0, { what: 'steel', m: 1, T: 500 }], ['b', 'tmass', 10, 0, { what: 'alu', m: 1, T: 0 }], ['l', 'hlink', 0, 0, { kind: 'glow', eps: 100, A: 0.1 }, [10, 0]]]); near('radiation (W)', (go(w, 1e-6), val(w, 'l', 'Q')), 5.670374e-9 * (773.15 ** 4 - 273.15 ** 4), 1e-3); go(w, 40000); near('…until both are as warm (°C)', val(w, 'a', 'T'), (500 * 460) / (460 + 897), 2e-3);
  // into the ground: the yearly wave, halved and late by theory
  { const a = 0.77 / 1700 / 840, om = (2 * Math.PI) / 86400, d = Math.sqrt((2 * a) / om); w = make([['o', 'bath', 0, 0, { T: 0, swing: 10, per: 24 }], ...Array.from({ length: 5 }, (_, i) => ['w' + i, 'hwall', 2 + i * 2, 0, { what: 'brick', d: 10, A: 1, T: 0 }, [2, 0]]), ['c', 'hlink', 0, 0, { G: 1e5 }, [2, 0]]], { rate: 3600 }); go(w, 6 * 86400); let m = 0; for (let i = 0; i < 48; i++) { go(w, 1800); m = Math.max(m, Math.abs(val(w, 'w0', 'T2'))); } near('10 cm deep the day’s swing is smaller (K)', m, 10 * Math.exp(-0.1 / d), 0.04); }
  w = make([['o', 'bath', 0, 0, { T: 0 }], ['p', 'hpump', 0, 0, { P: 1000, rel: 50 }, [8, 0]], ['r', 'bath', 8, 0, { T: 35 }]]); go(w, 10); near('a heat pump’s coefficient', val(w, 'p', 'cop'), 0.5 * 308.15 / 35, 1e-6); near('…its heating power (W)', val(w, 'p', 'Q'), 500 * 308.15 / 35, 1e-6);

  // molecules
  { const go2 = (p, n) => { const q = { ...defaultProps('molbox'), ...p }, B = new K.Molecules(q); let P = 0, k = 0; for (let i = 0; i < n; i++) { B.step(1 / 60, q); if (i > n / 3) { P += B.p; k++; } } return [B, P / k, q]; };
    let [B, P] = go2({ n: 300, same: true }, 1500); let e4 = 0, e2 = 0; for (let i = 0; i < B.n; i++) { const v2 = B.vx[i] ** 2 + B.vy[i] ** 2; e4 += v2 * v2 / B.n; e2 += v2 / B.n; } near('equally fast at first, then Maxwell’s spread: ⟨v⁴⟩/⟨v²⟩²', e4 / e2 ** 2, 2, 0.2); near('the energy stays (K)', B.temperature(), 293.15, 1e-6); const f = (300 * Math.PI * 0.055 ** 2 * 1.3) / (B.w * B.h); near('the pressure on the walls (kPa), with the room the discs take', P, B.ideal() * (1 + 2 * f), 0.08);
    [B] = go2({ n: 150, n2: 150, T: 300, Tb: 0 }, 1500); near('two gases, hot and cold: as warm in the end (K)', B.temperature(0), B.temperature(1), 0.12);
    [B] = go2({ n: 250, walls: 'at', Tw: 200 }, 1500); near('walls of 200 °C warm it up', B.temperature(), 473.15, 0.12); }
}
