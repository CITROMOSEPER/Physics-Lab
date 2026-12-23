"""Compares the mechanics with exact answers: python tests/run.py   (needs playwright and Chrome or Edge)

Runs the mechanics alone, without the page: tests/mechanics.js (pendulums, springs, slopes, gears… against their formulas),
tests/loads.js (beams against statics tables), tests/materials.js (water, sand…), then two seconds of every example.
"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parent.parent
code = "const FONT = 'sans-serif';\n" + "\n".join((root / "js" / f"{n}.js").read_text(encoding="utf-8") for n in ("util", "physics", "grains", "parts", "build", "loads", "examples"))
code = code.replace("'use strict';", "")
examples = """

for (const ex of EXAMPLES) {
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
    for script in (*((root / "tests" / f"{n}.js").read_text(encoding="utf-8") for n in ("mechanics", "loads", "materials")), examples):
        page = browser.new_page()
        page.on("console", lambda m: (lines.append(m.text), print(m.text, flush=True)))
        page.goto("about:blank")
        page.evaluate("(() => {" + code + "\n" + script + "\n})()")
    browser.close()
wrong = [l for l in lines if l.startswith("BAD")]
print(f"\n{len(wrong)} wrong" if wrong else "\nEverything is as it should be.")
sys.exit(bool(wrong))
