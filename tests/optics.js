// The light against formulas (run by tests/run.py). ok / BAD: got / wanted.
{
const out = (name, got, want, tol = 1e-3) => console.log((Math.abs(got - want) <= tol * Math.max(1e-12, Math.abs(want)) ? 'ok   ' : 'BAD  ') + name + ': ' + +(+got).toPrecision(6) + ' / ' + +(+want).toPrecision(6));
const near = (name, got, want, off) => console.log((Math.abs(got - want) <= off ? 'ok   ' : 'BAD  ') + name + ': ' + +(+got).toPrecision(6) + ' / ' + +(+want).toPrecision(6));
let n = 0; const C = (type, x, y, props = {}, more = {}) => ({ id: 'o' + n++, type, x, y, rot: 0, props: { ...defaultProps(type), ...props }, ...more });
const W = (list, settings = {}) => { const w = new OpticsWorld({ components: list, settings }); w.ready(1); return w; };
const get = (w, c, key) => TYPES[c.type].measures.find((m) => m.key === key).get(w.els.get(c.id), w);
const las = (p) => C('laser', 0, 0, p), det = (x, y = 0, p = {}, more) => C('detector', x, y, { D: 12, ...p }, more);
{ out('index of N-BK7 (d line)', Light.index('N-BK7', 587.6), 1.5168, 1e-4); out(' SF5', Light.index('SF5', 587.6), 1.6727, 1e-4); out(' water', Light.index('water', 589), 1.333, 1e-3); out(' calcite o', Light.index(Light.CRYSTALS.Calcite.o, 589.3), 1.6584, 2e-4); out(' calcite e', Light.index(Light.CRYSTALS.Calcite.e, 589.3), 1.4864, 2e-4); out(' LiNbO3 no', Light.index(Light.CRYSTALS.LiNbO3.o, 632.8), 2.286, 1e-3); out(' LiNbO3 ne', Light.index(Light.CRYSTALS.LiNbO3.e, 632.8), 2.2, 2e-3); out(' TGG', Light.index('TGG', 632.8), 1.954, 5e-3); }
{ const d = det(20); out('all of a laser’s power arrives', get(W([las({ P: 5 }), d]), d, 'P'), 5, 2e-3); }
for (const a of [0, 30, 60, 85]) { const d = det(20), w = W([las({ P: 1, a: 0 }), C('polarizer', 8, 0, { a }), d]); near(`Malus at ${a}°`, get(w, d, 'P'), Math.cos((a * Math.PI) / 180) ** 2, 2e-3); }
{ const d = det(20), w = W([las({ P: 1, pol: 'none' }), C('polarizer', 6, 0, { a: 0 }), C('polarizer', 8, 0, { a: 45 }), C('polarizer', 10, 0, { a: 90 }), d]); out('three polarizers on unpolarized light', get(w, d, 'P'), 0.125, 3e-3); }
{ const p = C('polarimeter', 20, 0), w = W([las({ a: 0 }), C('wave', 8, 0, { kind: 'quarter', a: 45 }), p]); near('quarter wave at 45°: circular', Math.abs(get(w, p, 'e')), 45, 0.05); }
{ const p = C('polarimeter', 20, 0), w = W([las({ a: 10 }), C('wave', 8, 0, { kind: 'half', a: 40 }), p]); near('half wave turns to 2a − a0', get(w, p, 'a'), 70, 0.05); }
{ // Brewster: no p back
  const B = (Math.atan(Light.index('N-BK7', 632.8)) * 180) / Math.PI, g = C('slab', 10, 0, { w: 40, h: 90 }, { rot: -B }), x0 = 10 - 2 / Math.cos((B * Math.PI) / 180), t = (2 * B * Math.PI) / 180;
  const back = (a) => { const d = det(x0 - 8 * Math.cos(t), 8 * Math.sin(t), { D: 6 }, { rot: 180 - 2 * B }), w = W([las({ P: 1, a }), g, d]); return get(w, d, 'P'); };
  near('Brewster’s angle: nothing of p', back(0), 0, 2e-4); out(' and of s, cos²2θ', back(90), (((1 - Light.index('N-BK7', 632.8) ** 2) / (1 + Light.index('N-BK7', 632.8) ** 2)) ** 2), 2e-2);
}
{ // a lens: where the paraxial rays meet
  const s = C('screen', 40, 0, { w: 5, h: 5 }), w = W([C('lamp', 0, 0, { D: 1 }), C('lens', 10, 0, { f: 100, shape: 'ideal' }), s]), r = w.light.recs.get(w.els.get(s.id))[0]; out('ideal lens: A = 1 − d/f', Math.abs(r.m.A), 2, 1e-4); out(' C = −1/f', r.m.C, -0.01, 1e-4);
  const f = (lam, type, p) => { const s2 = C('screen', 25, 0), w2 = W([las({ lam, w: 0.1 }), C(type, 10, 0, { f: 100, ...p }), s2]); return -1 / w2.light.recs.get(w2.els.get(s2.id))[0].m.C; };
  out('biconvex N-BK7, f at 587.6 nm', f(587.6, 'lens'), 100, 0.02); out(' longer for red by its dispersion', f(656.3, 'lens') - f(486.1, 'lens'), 100 / 64.2, 0.05); near('achromat: red and blue together', f(656.3, 'doublet') - f(486.1, 'doublet'), 0, 0.2); out(' its focal length', f(587.6, 'doublet'), 100.1, 0.02);
}
{ // a laser beam focused: w = λf/πw0
  const s = C('screen', 20, 0, { w: 0.2, h: 0.2 }), w = W([las({ w: 2 }), C('lens', 10, 0, { shape: 'ideal', f: 100 }), s]); out('focused laser: 2λf/πw0', get(w, s, 'd'), (4 * 632.8e-6 * 100) / (Math.PI * 2), 2e-2); }
{ const s = C('screen', 200, 0, { w: 20, h: 20 }), w = W([las({ w: 0.4 }), s]), zr = (Math.PI * 0.04) / 632.8e-6; out('a thin beam spreads', get(w, s, 'd'), 0.4 * Math.sqrt(1 + (2000 / zr) ** 2), 1e-2); }
{ // Michelson
  const M = (nm, coh = 100, off = 0) => { const d = det(10, 12, { D: 12 }, { rot: 90 }), w = W([las({ P: 1, coh, w: 2 }), C('splitter', 10, 0), C('mirror', 20 + off, 0, { fine: nm / 1000 }), C('mirror', 10, -10, {}, { rot: -90 }), d]); return get(w, d, 'P'); };
  const a = [0, 1, 2, 3].map((i) => M((i * 632.8) / 8)), m = Math.max(...a), l = Math.min(...a); near('Michelson: P(0) + P(λ/4) = 1', a[0] + a[2], 1, 5e-3); near(' P(λ/8) + P(3λ/8) = 1', a[1] + a[3], 1, 5e-3); near(' λ/2 further, the same again', M(632.8 / 2 + 30) - M(30), 0, 5e-3);
  const v = (off) => { const q = [0, 1, 2, 3].map((i) => M((i * 632.8) / 8, 0.1, off)), c = q[0] - q[2], s = q[1] - q[3]; return Math.hypot(c, s); }; near(' full contrast with equal arms', v(0), 1, 0.02); near(' none beyond the coherence length', v(20), 0, 0.02); }
{ // Fabry-Perot: Airy
  const R = 0.6, T = (nm) => { const d = det(30, 0, { D: 20 }), w = W([las({ P: 1, w: 4, coh: 1e5 }), C('mirror', 10, 0, { R: 60, D: 40 }), C('mirror', 11, 0, { R: 60, D: 40, fine: nm / 1000 }), d]); return get(w, d, 'P'); };
  const all = Array.from({ length: 16 }, (_, i) => T((i * 632.8) / 32)), F = (4 * R) / (1 - R) ** 2; near('Fabry–Perot: least 1/(1+F)', Math.min(...all), 1 / (1 + F), 0.01); near(' mean (1−R)/(1+R)', all.reduce((a, b) => a + b) / 16, (1 - R) / (1 + R), 0.01); }
{ // two slits, one slit, a hole, a disc: along the middle of a screen
  const row = (s, w) => { const p = screenPic(w.els.get(s.id)), j = p.nz >> 1; return Array.from({ length: p.nx }, (_, i) => [-s.props.w / 2 + p.d * (i + 0.4931), p.I[j * p.nx + i]]); };
  const s = C('screen', 110, 0, { w: 20, h: 4 }), w = W([las({ w: 3 }), C('slits', 10, 0, { n: 2, w: 40, d: 250 }), s]), r = row(s, w), top = r.filter(([x, v], i) => i && i < r.length - 1 && v > r[i - 1][1] && v >= r[i + 1][1] && Math.abs(x) < 9);
  out('two slits: λL/d', (top[top.length - 1][0] - top[0][0]) / (top.length - 1), (632.8e-6 * 1000) / 0.25, 0.02);
  const s1 = C('screen', 110, 0, { w: 30, h: 4 }), w1 = W([las({ w: 3 }), C('slits', 10, 0, { n: 1, w: 100 }), s1]), r1 = row(s1, w1).filter(([x]) => x > 3 && x < 10), lo = r1.reduce((a, b) => (b[1] < a[1] ? b : a)); near('one slit: first dark at λL/a', lo[0], 6.328, 0.2);
  const s2 = C('screen', 110, 0, { w: 24, h: 24 }), w2 = W([las({ w: 3 }), C('slits', 10, 0, { kind: 'hole', w: 150 }), s2]), r2 = row(s2, w2).filter(([x]) => x > 2.5 && x < 7.5), l2 = r2.reduce((a, b) => (b[1] < a[1] ? b : a)); near('round hole: first dark at 1.22 λL/D', l2[0], (1.22 * 632.8e-6 * 1000) / 0.15, 0.2);
  const s3 = C('screen', 110, 0, { w: 6, h: 6 }), w3 = W([las({ w: 12, P: 100 }), C('slits', 10, 0, { kind: 'disc', w: 1500 }), s3]), r3 = row(s3, w3), mid = r3.reduce((a, b) => (Math.abs(b[0]) < Math.abs(a[0]) ? b : a))[1], free = (2 * 100) / (Math.PI * 36), dk = r3.filter(([x]) => Math.abs(x) > 0.25 && Math.abs(x) < 0.5).reduce((a, b) => a + b[1], 0) / Math.max(1, r3.filter(([x]) => Math.abs(x) > 0.25 && Math.abs(x) < 0.5).length); out('Poisson’s spot: as bright as with no disc', mid, free * Math.exp((-2 * 0.75 ** 2) / 36), 0.08); console.log((dk < 0.4 * free ? 'ok   ' : 'BAD  ') + ' and dark round it: ' + dk / free);
}
{ const s = C('screen', 60, 0, { w: 700, h: 10 }), w = W([las({}), C('grating', 10, 0, { N: 600, D: 25 }), s]), x = w.light.recs.get(w.els.get(s.id)).map((r) => r.par.c.s).sort((a, b) => a - b), th = Math.asin(632.8e-6 * 600); near('grating: sin θ = λN', x.reduce((a, b) => (Math.abs(b - 500 * Math.tan(th)) < Math.abs(a - 500 * Math.tan(th)) ? b : a)), 500 * Math.tan(th), 1e-6); }
{ // calcite, 45°: walk-off
  const s = C('screen', 30, 0, { w: 10, h: 10 }), w = W([las({ a: 45, w: 0.4 }), C('crystal', 12, 0, { w: 20 }), s]), x = w.light.recs.get(w.els.get(s.id)).map((r) => r.par.c.s), no = Light.index(Light.CRYSTALS.Calcite.o, 632.8), ne = Light.index(Light.CRYSTALS.Calcite.e, 632.8), t = Math.PI / 4, rho = t - Math.atan((no * no / (ne * ne)) ** -1 * Math.tan(t)); out('calcite: the extraordinary ray steps aside', Math.abs(x[0] - x[1]), 20 * Math.abs(Math.tan(rho)), 1e-3); }
{ const p = (mat, l, B, lam) => { const q = C('polarimeter', 20, 0, { zero: 90 }), w = W([las({ lam }), C('faraday', 10, 0, { mat, l, by: 'field', B }), q]); return get(w, q, 'a'); };
  near('TGG 200 mT, 11 mm, 632.8 nm: V·B·l', p('TGG', 11, 200, 632.8), (-133.3 * 0.2 * 0.011 * 180) / Math.PI, 0.15); near(' the other way with the field', p('TGG', 11, -200, 632.8), 16.8, 0.15);
  // the student lab's measured slopes (degrees to the tesla and metre): red, green, blue; the rod's own are within a few percent, the readings within a degree
  for (const [lam, want] of [[625, 8603], [525, 11857], [465, 18080]]) out(` TGG as measured in the lab, ${lam} nm`, (Math.abs(p('TGG', 11, 200, lam)) / 0.2 / 0.011), want, 0.12); for (const [lam, want] of [[625, 738], [525, 1074], [465, 1608]]) out(` flint glass as measured, ${lam} nm`, p('SF5', 20, 160, lam) / 0.16 / 0.02, want, 0.15); }
{ // there and back through a Faraday rod: twice as far; through sugar: undone
  const go = (part) => { const q = C('polarimeter', 5, 8, {}, { rot: 90 }), w = W([las({ a: 90 }), C('splitter', 5, 0), part, C('mirror', 25, 0), q]); return get(w, q, 'a'); };
  near('Faraday, there and back: twice', Math.abs(90 - go(C('faraday', 15, 0, { by: 'field', B: 500, l: 11 }))), (2 * 133.3 * 0.5 * 0.011 * 180) / Math.PI, 0.3); near(' sugar, there and back: nothing', go(C('cuvette', 15, 0, { A: 'suc', cA: 1, l: 50 })), 90, 0.05); }
{ const q = C('polarimeter', 30, 0, { zero: 90 }), w = W([C('laser', 0, 0, { lam: 589.3 }), C('cuvette', 12, 0, { A: 'suc', cA: 1, l: 100 }), q]); near('1 mol/L sugar, 1 dm: to the right by 22.8°', get(w, q, 'a'), -22.76, 0.1); }
{ // Pockels cell: from dark to bright
  const P = (V) => { const d = det(30), w = W([las({ P: 1, a: 0, w: 0.6 }), C('pockels', 10, 0, { V, a: 45, gap: 3.4 }), C('polarizer', 16, 0, { a: 90 }), d]); return get(w, d, 'P'); };
  const no = Light.index(Light.CRYSTALS.LiNbO3.o, 632.8), ne = Light.index(Light.CRYSTALS.LiNbO3.e, 632.8), U = (632.8e-9 * 0.0034) / (0.02 * (ne ** 3 * 30.9e-12 - no ** 3 * 9.6e-12)), a = P(0), b = P(U), c = P(2 * U); near('Pockels cell: P(0) + P(Uπ)', a + b, 0.99, 0.02); near(' P(2Uπ) = P(0)', c, a, 0.02); out(' Uπ of the lab’s cell, V', U, 500, 0.05); }
{ const d = det(30), w = W([C('lamp', 0, 0, {}), C('mono', 6, 0, { lam: 600 }), C('cuvette', 12, 0, { A: 'cu', B: 'nh3', cA: 0.02, vA: 1, cB: 2, vB: 1 }), d]); near('Beer–Lambert: A = ε c l', get(w, d, 'A'), 0.01 * Chem.eps('Cu(NH₃)₄²⁺', 600), 0.02);
  const A = (cA) => { const e = det(30), v = W([C('lamp', 0, 0, {}), C('mono', 6, 0, { lam: 800 }), C('cuvette', 12, 0, { cA }), e]); return get(v, e, 'A'); }; near(' twice as much, twice the absorbance', A(0.1) / A(0.05), 2, 0.01); }
{ const m = Chem.mix({ A: 'hcl', cA: 0.1, vA: 10, B: 'naoh', cB: 0.1, vB: 10, drop: 'none', T: 25 }); near('acid and lye alike: pH', m.pH, 7, 1e-6); near(' 0.01 mol/L acid', Chem.mix({ A: 'hcl', cA: 0.01, vA: 1, B: 'water', cB: 0, vB: 0, drop: 'none', T: 25 }).pH, 2, 1e-6); }
{ // quarter-wave layer on glass; half as much light from a soap film's own formula
  const r = Light.layers([{ n: 1.38, d: 550 / 4 / 1.38 }], 1.52, 550); out('quarter wave of MgF₂ on glass', r[2] ** 2 + r[3] ** 2, ((1.52 - 1.38 ** 2) / (1.52 + 1.38 ** 2)) ** 2, 1e-6); const b = Light.layers([], 1.5, 600, Math.cos(0.5)); const s = Math.sin(0.5) / 1.5, c2 = Math.sqrt(1 - s * s); out(' bare glass at a slant, s', b[2], (Math.cos(0.5) - 1.5 * c2) / (Math.cos(0.5) + 1.5 * c2), 1e-9); out(' and p', b[0], (1.5 * Math.cos(0.5) - c2) / (1.5 * Math.cos(0.5) + c2), 1e-9); }
{ const f = C('fibre', 22, 0, { w: 5, r1: 180, r2: 0 }, { q: [[10, 0]] }), d = det(36), w0 = (4 * 632.8e-6 * 10) / (Math.PI * 0.005) / 1, w = W([las({ P: 1, w: w0 }), C('lens', 21, 0, { shape: 'ideal', f: 10 }), f, d]); near('fibre: a matched beam goes in', get(w, f, 'got'), 1, 0.05); near(' and out at the other end', get(w, d, 'P'), 1, 0.06); }
{ const pr = C('prism', 12, 0, { glass: 'N-SF11', kind: '60', L: 40 }), nn = Light.index('N-SF11', 632.8), i = Math.asin(nn / 2), dev = 2 * i - Math.PI / 3, a = dev / 2;      // (up at half of it, down at the other half)
  const l = C('laser', 11 - 10 * Math.cos(a), 10 * Math.sin(a), {}, { rot: (-a * 180) / Math.PI }), w = W([l, pr]), D = w.light.chiefs.pop().D; near('prism, least deviation', Math.acos(Math.min(1, Math.cos(a) * D[0] + Math.sin(a) * D[1])) * 180 / Math.PI, (dev * 180) / Math.PI, 0.05); }
{ const M = micro({ obj: '20', light: 'white' }); out('objective 20×/0.45: λ/2NA, µm', M.d, 0.611, 2e-3); }
}
