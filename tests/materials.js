// Water, sand and jelly (run by tests/run.py). These are only nearly exact: each within the share given.
const tank = (fills, bodies, s = 0.03) => { const w = new World({}); for (const b of [wall(-0.7, -0.1, 0.7, 0), wall(-0.8, -0.1, -0.6, 1.2), wall(0.6, -0.1, 0.8, 1.2), ...bodies]) w.body(b); for (let i = 3; i < w.bodies.length; i++) for (let j = 0; j < i; j++) w.pairs.push([w.bodies[i], w.bodies[j]]); w.ready(); w.grains = new Grains(w, s, fills, [], [-3, -2, 3, 6]); return w; };
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const wall = (x0, y0, x1, y1) => ({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, fixed: true, collide: true, mu: 0.6, shapes: [{ r: 0, p: box(-(x1 - x0) / 2, -(y1 - y0) / 2, (x1 - x0) / 2, (y1 - y0) / 2) }] });
const near = (name, got, want, by) => console.log((Math.abs(got - want) <= by ? 'ok   ' : 'BAD  ') + name + ': ' + got.toFixed(3) + ' / ' + want + ' ±' + by);
const run = (w, t) => { while (w.t < t && w.step()); return w.grains; };
{ // a block of 5 kg/m² in water of 10: half of it under
  const b = { x: 0, y: 0.6, m: 0.12 * 5, I: (0.12 * 5 * 0.25) / 12, collide: true, mu: 0.3, e: 0, shapes: [{ r: 0, p: box(-0.2, -0.15, 0.2, 0.15) }] }, w = tank([{ mat: 'water', poly: box(-0.6, 0, 0.6, 0.4) }], [b]), g = run(w, 2.5), q = w.bodies[3];
  let lift = 0, y = 0; for (let i = 0; i < 400; i++) { w.step(); lift += g.F[1] / 400; y += q.y / 400; }
  const ys = []; for (let i = 0; i < g.n; i++) if (Math.abs(g.x[i]) > 0.35) ys.push(g.y[i]); ys.sort((p, r) => r - p);
  near('floating: lift over weight', lift / (q.m * 9.81), 1, 0.05); near(' share under water', (ys[Math.floor(ys.length * 0.02)] + g.s / 2 - (y - 0.15)) / 0.3, 0.5, 0.06);
}
// lying on the floor (or in a corner of it) with water let in beside it: a light one comes up, a heavy one stays
for (const [name, at, rho, up] of [['a light block on the floor', 0, 5, true], ['a light block in a corner', 0.45, 3, true], ['a heavy block on the floor', 0, 14, false]]) {
  const b = { x: at, y: 0.1, m: 0.06 * rho, I: (0.06 * rho * 0.13) / 12, collide: true, mu: 0.3, e: 0, shapes: [{ r: 0, p: box(-0.15, -0.1, 0.15, 0.1) }] }, l = at - 0.16, r = at + 0.16;
  const w = tank([{ mat: 'water', poly: box(-0.6, 0, l, 0.45) }, ...(r < 0.55 ? [{ mat: 'water', poly: box(r, 0, 0.6, 0.45) }] : [])], [b]), g = run(w, 4), q = w.bodies[3]; let y = 0; for (let i = 0; i < 300; i++) { w.step(); y += q.y / 300; }
  console.log(((y > 0.14) === up ? 'ok   ' : 'BAD  ') + name + (up ? ' comes up: ' : ' stays: ') + y.toFixed(3) + ' m (0.1 on the floor)');
}
{ const g = run(tank([{ mat: 'water', poly: box(-0.6, 0, 0.6, 0.4) }], []), 2), v = g.energy().ke; near('water comes to rest', v, 0, 0.004); let top = 0; for (let i = 0; i < g.n; i++) top = Math.max(top, g.y[i]); near(' as high as it was drawn', top + g.s / 2, 0.4, 0.05); }
{ const g = run(tank([{ mat: 'sand', poly: box(-0.1, 0, 0.1, 0.6) }], []), 3); let top = 0; for (let i = 0; i < g.n; i++) top = Math.max(top, g.y[i]); console.log((top > 0.13 ? 'ok   ' : 'BAD  ') + 'sand stays a heap: ' + top.toFixed(3) + ' m high'); }
{ const g = run(tank([{ mat: 'jelly', poly: box(-0.2, 0.2, 0.2, 0.5) }], []), 2.5); let a = 9, b = 0; for (let i = 0; i < g.n; i++) { a = Math.min(a, g.y[i]); b = Math.max(b, g.y[i]); } near('jelly keeps its shape', b - a, 0.27, 0.05); }
{ const g = run(tank([{ mat: 'oil', poly: box(-0.6, 0, 0.6, 0.12) }, { mat: 'water', poly: box(-0.6, 0.12, 0.6, 0.27) }], []), 6); const m = [0, 0], k = [0, 0]; for (let i = 0; i < g.n; i++) { m[g.mat[i]] += g.y[i]; k[g.mat[i]]++; } console.log((m[1] / k[1] > m[0] / k[0] + 0.03 ? 'ok   ' : 'BAD  ') + 'oil rises through water: ' + (m[1] / k[1]).toFixed(3) + ' over ' + (m[0] / k[0]).toFixed(3)); }
{ // a U drawn by hand, cut into convex pieces: the same area, all convex
  const P = [[0, 0], [4, 0], [4, 3], [3, 3], [3, 1], [1, 1], [1, 3], [0, 3]], L = pieces(P); near('pieces of a U add up', L.reduce((s, q) => s + polyArea(q.p).a, 0), 8, 1e-9);
}
{ // a tap pours only while it is open
  const w = tank([], []); w.grains = new Grains(w, 0.03, [], [{ mat: 'water', x: 0, y: 1, ux: 1, uy: 0, speed: 1, width: 0.1, shut: true }], [-3, -2, 3, 6]); const g = run(w, 0.5), n0 = g.n; g.taps[0].shut = false; run(w, 1); const n1 = g.n; g.taps[0].shut = true; run(w, 1.5);
  console.log((n0 === 0 && n1 > 30 && g.n === n1 ? 'ok   ' : 'BAD  ') + `a tap: shut ${n0}, open ${n1}, shut again ${g.n}`);
}
