"""Compares the mechanics with exact answers: python tests/run.py   (needs playwright and Chrome or Edge)

Runs the mechanics alone, without the page: tests/mechanics.js (pendulums, springs, slopes, gears… against their formulas),
tests/loads.js (beams against statics tables), tests/materials.js (water, sand…), tests/optics.js (light against its formulas),
tests/space.js (orbits), tests/thermo.js (gases and heat), tests/fields.js (electric and magnetic fields, waves),
then two seconds of every example, and the light of every optics example.
"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")                 # (a Windows console's own code page has no −)
root = Path(__file__).resolve().parent.parent
code = "const FONT = 'sans-serif';\n" + "\n".join((root / "js" / f"{n}.js").read_text(encoding="utf-8") for n in ("util", "physics", "grains", "parts", "build", "loads", "graph", "icons", "optics", "chem", "optparts", "optview", "microscope", "kinds", "rocket", "space", "thermo", "fieldsolve", "fields", "examples", "optrows", "optexamples", "spaceexamples", "thermoexamples", "fieldexamples"))
code = code.replace("'use strict';", "")
examples = """

for (const ex of EXAMPLES.filter((e) => WHICH === 'all' || WHICH === exKindOf(e))) {
  if (ex.optics) {
    const t0 = performance.now();
    const w = new OpticsWorld({ components: ex.build().components.map((c) => ({ ...c, q: c.q || (TYPES[c.type].pts || []).map((p) => p.slice()), props: { ...defaultProps(c.type), ...c.props } })), settings: ex.build().settings || {} });
    w.ready(1); let bad = w.error || '', said = '';
    for (const el of w.els.values()) for (const m of TYPES[el.c.type].measures || []) { const v = m.get(el, w); if (['P', 'T', 'A', 'a'].includes(m.key)) said += ` ${el.id}.${m.key}=${+(+v).toPrecision(4)}`; if (v === undefined) bad = m.label; }
    console.log((bad ? 'BAD  ' : 'ok   ') + ex.name + ` ${Math.round(performance.now() - t0)} ms ` + bad + said);
    continue;
  }
  if (KINDS[exKindOf(ex)].lab) {
    const t0 = performance.now(), b = ex.build(), K = KINDS[exKindOf(ex)], T = (ex.build().settings?.rate || K.rate0) * 8;
    const w = new K.World({ kind: exKindOf(ex), components: b.components.map((c) => ({ ...c, q: c.q || (TYPES[c.type].pts || []).map((p) => p.slice()), props: { ...defaultProps(c.type), ...c.props } })), settings: { rate: K.rate0, ...K.settings(b.settings || {}), ...(b.settings?.rate ? { rate: b.settings.rate } : {}) } });
    w.ready(1); w.budget = 1500; let went = 0; if (w.moving) while (went < T && performance.now() - t0 < 4000) { const q = w.advance((T - went) / 4 + 1e-15); if (!(q > 0)) break; went += q; }
    let bad = w.error || (ex.fails ? '' : w.errors.map((e) => e.msg).join('; '));
    for (const el of w.els.values()) for (const m of TYPES[el.c.type].measures || []) if (m.get(el, w) === undefined) bad = `${el.c.type}: ${m.label}`;
    if (w.moving && went < T * 0.5) bad = bad || `too slow: ${(100 * went / T).toFixed(0)}%`;
    console.log((bad ? 'BAD  ' : 'ok   ') + ex.name + ` ${Math.round(performance.now() - t0)} ms ` + bad);
    continue;
  }
  const comps = ex.build().components.map((c) => ({ ...c, q: c.q || (TYPES[c.type].pts || []).map((p) => p.slice()), props: { ...defaultProps(c.type), ...c.props } }));
  const net = buildWorld({ components: comps, settings: {} }), w = net.world;
  for (let i = 0; i < (w.grains ? 500 : 2000); i++) if (!w.step()) break;
  const loads = ex.mode === 'loads' ? new Loads({ components: comps, settings: {} }, net, false) : null;
  if (loads && (loads.error || loads.notes.length)) w.error = loads.error || loads.notes[0].msg;
  console.log((w.error || net.errors.length ? 'BAD  ' : 'ok   ') + ex.name + ' ' + (w.error || net.errors.map((e) => e.msg).join('; ')));
}
"""
lines = []
with sync_playwright() as p:
    for channel in ("chrome", "msedge"):
        try:
            browser = p.chromium.launch(channel=channel)
            break
        except Exception:
            continue
    only = sys.argv[1:]                    # (python tests/run.py optics: just these; examples-optics, examples-space…: one kind of them)
    for script in (*((root / "tests" / f"{n}.js").read_text(encoding="utf-8") for n in ("mechanics", "loads", "materials", "optics", "space", "thermo", "fields") if not only or n in only), *([examples] if not only or any(o.startswith("examples") for o in only) else [])):
        page = browser.new_page()
        page.on("console", lambda m: (lines.append(m.text), print(m.text, flush=True)))
        page.on("pageerror", lambda e: lines.append(f"BAD  {e}"))
        page.goto("about:blank")
        page.evaluate("(() => {const WHICH = '" + next((o[9:] for o in only if o.startswith("examples-")), "all") + "';" + code + "\n" + script + "\n})()")
    browser.close()
wrong = [l for l in lines if l.startswith("BAD")]
print(f"\n{len(wrong)} wrong" if wrong else "\nEverything is as it should be.")
sys.exit(bool(wrong))
