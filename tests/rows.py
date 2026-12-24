"""Does the measurements of the optics examples and writes them down in js/optrows.js:  python tests/rows.py   (needs playwright and Chrome or Edge)

Run it after a change to the light, or to an example with a table. With --check it only compares: is what is written down still what is measured?
"""
import json
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
root = Path(__file__).resolve().parent.parent
code = "const FONT = 'sans-serif';\nconst OPT_ROWS = {};\n" + "\n".join((root / "js" / f"{n}.js").read_text(encoding="utf-8") for n in ("util", "physics", "grains", "parts", "build", "loads", "graph", "icons", "optics", "chem", "optparts", "optview", "microscope", "examples", "optexamples", "bench"))
code = code.replace("'use strict';", "")
script = r"""
const slope = (rows, i = 1) => Bench.fit(rows.map((r) => [r[0], r[i]])).k, sig = (v, n = 3) => String(+v.toPrecision(n)), top = (rows, i = 1) => rows.reduce((a, r) => (r[i] > a[i] ? r : a));
const UNIT = '°/(T·m)', big = (v) => { const e = Math.floor(Math.log10(Math.abs(v))); return `${(v / 10 ** e).toFixed(2)} · 10${String(e).replace(/./g, (c) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[c])}`; };
const RES = {
  'Magneto-optics: TGG crystal': (r) => `V = ${sig(slope(r) * 1000)} °/T / 0.011 m = ${big(slope(r) * 1000 / 0.011).replace('-', '−')} ${UNIT}`,
  'Magneto-optics: flint glass': (r) => `V = ${sig(slope(r) * 1000)} °/T / 0.020 m = ${big(slope(r) * 1000 / 0.02)} ${UNIT}`,
  'Sellotape: colors and retardation': (r) => `R = n · ${sig(slope(r))} nm`,
  'Stress in plastics': (r) => `R = ${sig(slope(r))} nm/N · F`,
  'Stress in glass, with a 550 nm plate': (r) => `R = ${sig(slope(r))} nm/MPa · σ`,
  'The half-wave voltage': (r) => { const m = r.map((q, i) => [q, i]).filter(([q, i]) => i && i < r.length - 1 && (q[1] - r[i - 1][1]) * (r[i + 1][1] - q[1]) <= 0).map(([q]) => q[0]); return `Uπ = ${m[1]} V − ${m[0]} V = ${m[1] - m[0]} V`; },
  'Spectrophotometry: an absorption spectrum': (r) => `λ = ${top(r)[0]} nm, A = ${sig(top(r)[1])}`,
  'Concentration from a calibration line': (r, q) => `c = A / k = ${sig(q)} / ${sig(slope(r))} L/mol = ${sig(q / slope(r))} mol/L`,
  'Microscope: the smallest detail': () => 'd = λ / 2NA, λ = 550 nm',
  'Microscope: the size of the field': (r) => `${sig(r[0][0] * r[0][1] / 1000)} mm / M`,
  'Sugar turns light': (r) => `[α] = ${sig(-slope(r))}° / 0.3423 g/mL / 1 dm = ${sig(-slope(r) / 0.3423)}° ↻`,
  'Fabry–Perot resonator': (r) => { const m = r.filter((q, i) => i && i < r.length - 1 && q[1] > r[i - 1][1] && q[1] >= r[i + 1][1] && q[1] > 0.3).map((q) => q[0]); return m.length > 1 ? `λ / 2 = ${sig(m[1])} − ${sig(m[0])} = ${sig(m[1] - m[0])} µm` : ''; },
  'Potassium permanganate, thinner and thinner': (r) => `ε = ${sig(slope(r))} L/(mol·cm)`,
  'Acid, lye and an indicator': () => '0.1 mol/L · 10 mL = 0.1 mol/L · 10 mL',
};
const all = {};
for (const ex of EXAMPLES.filter((e) => e.optics)) {
  const d = ex.build(), T = validTable(d.settings.table); if (!T || (WHICH >= 0 && Object.keys(RES).indexOf(ex.name) % 3 !== WHICH)) continue;
  const S = { components: d.components.map((c) => ({ ...c, q: c.q || (TYPES[c.type].pts || []).map((p) => p.slice()), props: { ...defaultProps(c.type), ...c.props } })), settings: d.settings }, rows = [];
  let other = 0;
  const read = (col, w) => { const el = w.els.get(col.id), D = TYPES[el.c.type], v = col.m ? D.measures.find((q) => q.key === col.k).get(el, w) : el.c.props[col.k]; if (S.components.some((c) => c.id === 'det2') && !other) other = TYPES.detector.measures.find((q) => q.key === 'A').get(w.els.get('det2'), w); return Number.isFinite(v) ? +(col.k === 'P' ? v.toFixed(4) : v.toPrecision(5)) + 0 : null; };
  await Bench.run(S, T, 0, read, (row) => { rows.push(row); });
  all[ex.name] = { rows, res: RES[ex.name] ? RES[ex.name](rows, other) : '' };
}
return all;
"""
def work(which):
    with sync_playwright() as p:
        for channel in ("chrome", "msedge"):
            try:
                browser = p.chromium.launch(channel=channel)
                break
            except Exception:
                continue
        page = browser.new_page()
        page.goto("about:blank")
        got = page.evaluate("(async () => {const WHICH = %d;" % which + code + "\n" + script + "\n})()")
        browser.close()
        return got


if __name__ == "__main__":
    from concurrent.futures import ProcessPoolExecutor
    with ProcessPoolExecutor(3) as pool:
        parts = list(pool.map(work, (0, 1, 2)))
    got = {k: v for part in parts for k, v in part.items()}
    out = root / "js" / "optrows.js"
    text = "'use strict';\n// The measurements already done in the optics examples: written by tests/rows.py, not by hand.\nconst OPT_ROWS = {\n" + "".join(f"  {json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False, separators=(',', ':'))},\n" for k, v in sorted(got.items())) + "};\n"
    if "--check" in sys.argv:
        old = out.read_text(encoding="utf-8")
        had = {json.loads(l.split(": {", 1)[0].strip()): json.loads("{" + l.split(": {", 1)[1].rstrip(",\n")) for l in old.splitlines() if l.startswith("  \"")}
        bad = [k for k in got if k not in had or len(had[k]["rows"]) != len(got[k]["rows"]) or any(abs((a or 0) - (b or 0)) > 0.01 * max(1e-3, abs(a or 0), abs(b or 0)) for r, s in zip(had[k]["rows"], got[k]["rows"]) for a, b in zip(r, s))]
        print("BAD  measured differently now: " + ", ".join(bad) if bad else f"ok   {len(got)} examples' measurements are still what is measured")
        sys.exit(bool(bad))
    out.write_text(text, encoding="utf-8", newline="\n")
    for k, v in got.items():
        print(len(v["rows"]), k, "|", v["res"])
