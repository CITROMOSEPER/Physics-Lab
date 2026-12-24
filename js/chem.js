'use strict';
// Solutions: what is in a cuvette, once what was poured together has reacted, and what that does to light. Only the substances and
// reactions listed here, not chemistry in general.
//
// Absorption bands are Gaussians over the light's frequency: [peak (nm), ε there (L/(mol·cm)), width at half height (nm)]. The
// numbers are the usual textbook ones, rounded; they depend a little on the solvent and the salts around (docs/optics.md).

const Chem = (() => {
  const SPECIES = {
    'Cu²⁺': { bands: [[810, 12, 260], [240, 60, 60]] },
    'Cu(NH₃)²⁺': { bands: [[745, 20, 200]] }, 'Cu(NH₃)₂²⁺': { bands: [[680, 31, 180]] }, 'Cu(NH₃)₃²⁺': { bands: [[640, 44, 170]] }, 'Cu(NH₃)₄²⁺': { bands: [[605, 55, 165]] },
    'Fe³⁺': { bands: [[300, 1000, 80], [350, 90, 90]] },
    'FeSCN²⁺': { bands: [[457, 4700, 125]] },
    'MnO₄⁻': { bands: [[525, 1750, 34], [545, 1450, 26], [507, 1100, 30], [310, 1700, 60]] },
    'Methylene blue': { bands: [[664, 74000, 42], [612, 30000, 55]] },
    'Yellow dye (E102)': { bands: [[427, 23000, 95]] }, 'Blue dye (E133)': { bands: [[630, 120000, 42], [408, 15000, 30]] },
    Sucrose: { turn: 66.5, M: 342.3 }, Glucose: { turn: 52.7, M: 180.16 }, Fructose: { turn: -92, M: 180.16 },
    'BTB yellow': { bands: [[433, 17000, 95]] }, 'BTB blue': { bands: [[616, 36000, 90]] },
    'MO red': { bands: [[508, 40000, 95]] }, 'MO yellow': { bands: [[464, 26000, 105]] },
    'Phenolphthalein pink': { bands: [[552, 30000, 55]] },
  };
  /* What can be poured in, and the most of it that dissolves (mol/L). */
  const STUFF = {
    water: { name: 'Water', most: 0 },
    cu: { name: 'Copper sulfate', f: 'CuSO₄', most: 1.3, def: 0.1 }, nh3: { name: 'Ammonia', f: 'NH₃', most: 15, def: 1 },
    fe: { name: 'Iron(III) nitrate', f: 'Fe(NO₃)₃', most: 2, def: 0.002 }, scn: { name: 'Potassium thiocyanate', f: 'KSCN', most: 10, def: 0.002 },
    mn: { name: 'Potassium permanganate', f: 'KMnO₄', most: 0.4, def: 2e-4 }, mb: { name: 'Methylene blue', most: 0.1, def: 1e-5 },
    yellow: { name: 'Yellow food dye', f: 'E102', most: 0.1, def: 3e-5 }, blue: { name: 'Blue food dye', f: 'E133', most: 0.1, def: 6e-6 },
    suc: { name: 'Sugar (sucrose)', f: 'C₁₂H₂₂O₁₁', most: 5.8, def: 1 }, glu: { name: 'Glucose', f: 'C₆H₁₂O₆', most: 5, def: 1 }, fru: { name: 'Fructose', f: 'C₆H₁₂O₆', most: 5, def: 1 },
    hcl: { name: 'Hydrochloric acid', f: 'HCl', most: 12, def: 0.1 }, naoh: { name: 'Sodium hydroxide', f: 'NaOH', most: 19, def: 0.1 },
  };
  const DROPS = { none: 'None', btb: 'Bromothymol blue', mo: 'Methyl orange', phph: 'Phenolphthalein' };
  const DYE = { btb: { pK: 7.1, acid: 'BTB yellow', base: 'BTB blue', c: 3e-5 }, mo: { pK: 3.5, acid: 'MO red', base: 'MO yellow', c: 2e-5 }, phph: { pK: 9.4, acid: null, base: 'Phenolphthalein pink', c: 3e-5 } };

  const zero = (f, lo, hi) => { for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (f(m) > 0) hi = m; else lo = m; } return (lo + hi) / 2; };

  /** How fast sucrose falls apart in acid, 1/s: first order, by the acid's strength (h, mol/L) and the temperature (°C). */
  const inversion = (h, T) => 6.2e-4 * h * Math.exp(-(108000 / 8.314) * (1 / (T + 273.15) - 1 / 308.15));

  /**
   * p: { A, cA, vA, B, cB, vB (mL), drop, T (°C) }, t: seconds since they were poured together.
   * → { list: Map of species → mol/L, pH, what: the reaction, if one happened }
   */
  function mix(p, t = 0) {
    const V = p.vA + p.vB || 1, n = {}, list = new Map(), put = (k, c) => { if (c > 1e-14) list.set(k, (list.get(k) || 0) + c); };
    for (const [s, c, v] of [[p.A, p.cA, p.vA], [p.B, p.cB, p.vB]]) if (s !== 'water' && v > 0) n[s] = (n[s] || 0) + (c * v) / V;
    let what = '';
    // acid and lye: what is left of the one there is more of
    let h = (n.hcl || 0) - (n.naoh || 0);
    if (n.hcl && n.naoh) what = 'H⁺ + OH⁻ → H₂O';
    if (n.nh3 && n.hcl) { const k = Math.min(n.nh3, n.hcl); n.nh3 -= k; h -= k; what = 'NH₃ + H⁺ → NH₄⁺'; }
    const x = h / 2 + Math.sqrt((h * h) / 4 + 1e-14); let pH = -Math.log10(h < 0 ? 1e-14 / (-h / 2 + Math.sqrt((h * h) / 4 + 1e-14)) : x);
    if (n.nh3 && h <= 1e-9 && !n.naoh) pH = 14 + Math.log10(Math.sqrt(1.8e-5 * n.nh3) || 1e-7);
    if (n.cu) {
      if (n.nh3) {            // step by step: up to four ammonias round each copper
        const b = [1, 10 ** 4.04, 10 ** 7.47, 10 ** 10.27, 10 ** 11.75], C = n.cu, A = n.nh3;
        const parts = (a) => { const q = b.map((k, i) => k * a ** i), s = q.reduce((u, v) => u + v, 0); return q.map((v) => (C * v) / s); };
        const a = zero((a) => a + parts(a).reduce((s, c, i) => s + i * c, 0) - A, 0, A), P = parts(a);
        ['Cu²⁺', 'Cu(NH₃)²⁺', 'Cu(NH₃)₂²⁺', 'Cu(NH₃)₃²⁺', 'Cu(NH₃)₄²⁺'].forEach((k, i) => put(k, P[i]));
        what = 'Cu²⁺ + 4 NH₃ ⇌ Cu(NH₃)₄²⁺';
      } else put('Cu²⁺', n.cu);
    }
    if (n.fe) {
      let c = 0;
      if (n.scn) { const K = 138, a = n.fe + n.scn + 1 / K; c = (a - Math.sqrt(a * a - 4 * n.fe * n.scn)) / 2; put('FeSCN²⁺', c); what = 'Fe³⁺ + SCN⁻ ⇌ FeSCN²⁺'; }
      put('Fe³⁺', n.fe - c);
    }
    if (n.mn) put('MnO₄⁻', n.mn);
    if (n.mb) put('Methylene blue', n.mb);
    if (n.yellow) put('Yellow dye (E102)', n.yellow);
    if (n.blue) put('Blue dye (E133)', n.blue);
    if (n.suc) {
      const left = h > 1e-6 ? Math.exp(-inversion(h, p.T) * t) : 1, gone = n.suc * (1 - left);
      put('Sucrose', n.suc * left); put('Glucose', gone); put('Fructose', gone);
      if (h > 1e-6) what = 'C₁₂H₂₂O₁₁ + H₂O → C₆H₁₂O₆ + C₆H₁₂O₆';
    }
    if (n.glu) put('Glucose', n.glu);
    if (n.fru) put('Fructose', n.fru);
    const d = DYE[p.drop];
    if (d) { const f = 1 / (1 + 10 ** (d.pK - pH)); put(d.base, d.c * f); if (d.acid) put(d.acid, d.c * (1 - f)); }
    return { list, pH, what };
  }
  const bandAt = ([l0, e, w], lam) => { const s = (1e7 * w) / (l0 * l0), d = 1e7 / lam - 1e7 / l0; return e * Math.exp(-4 * Math.LN2 * (d / s) ** 2); };
  /** ε of one species, L/(mol·cm). */
  const eps = (k, lam) => (SPECIES[k].bands || []).reduce((s, b) => s + bandAt(b, lam), 0);
  /** Absorbance to the cm. */
  const absorb = (m, lam) => { let s = 0; for (const [k, c] of m.list) s += c * eps(k, lam); return s; };
  /** How far it turns polarized light, in degrees to the cm (clockwise, for whom the light comes to, is positive as chemists count it). */
  const turns = (m, lam) => { let s = 0; for (const [k, c] of m.list) { const q = SPECIES[k]; if (q.turn) s += (q.turn * c * q.M) / 1e4; } return s * (589.3 / lam) ** 2.1; };

  return { SPECIES, STUFF, DROPS, mix, eps, absorb, turns, inversion };
})();
