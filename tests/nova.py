"""Nova without an AI: python tests/nova.py   (needs playwright and Chrome or Edge)

Opens the app, and lets Nova's builder (js/nova.js, js/novascene.js) make every set-up it is told about; then holds a conversation with a
stand-in for the provider: a first answer that would not work, which must go back with what is wrong, and a second one that does. Nothing is sent anywhere.
"""
import functools, http.server, json, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
root = Path(__file__).resolve().parent.parent
bad = []


def ok(name, good, info=""):
    print(("ok   " if good else "BAD  ") + name, "" if good else info)
    if not good: bad.append(name)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


BUILD, WRONG, ASK = ['A1 anchor 0,0', 'B1 bar A1 8<-60 m=0.1', 'W1 wheel B1.2 r=0.08 m=2'], ['A1 anchor 0,0', 'B1 bar A9 8<-60 shine=3'], 'Build me a pendulum'
http.server.ThreadingHTTPServer.request_queue_size = 128       # (the page asks for some fifty files at once)
server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(root)))
threading.Thread(target=server.serve_forever, daemon=True).start()
answers, asked = [], []


def provider(route):
    asked.append(json.loads(route.request.post_data))
    route.fulfill(status=200, content_type="application/json", headers={"access-control-allow-origin": "*"},
                  body=json.dumps({"candidates": [{"content": {"parts": [{"text": json.dumps(answers.pop(0))}]}}]}))


with sync_playwright() as p:
    for channel in ("chrome", "msedge"):
        try:
            browser = p.chromium.launch(channel=channel); break
        except Exception: continue
    page = browser.new_page(); page.on("pageerror", lambda e: ok("no errors on the page", False, str(e)))
    page.context.route("**/generativelanguage.googleapis.com/**", provider)
    page.goto(f"http://127.0.0.1:{server.server_port}/"); page.wait_for_function("window.app && app.novaReady")
    for name, wrong in page.evaluate("""() => {
      const K = NovaScene.KNOWN, sets = Array.isArray(K) ? EXAMPLES.filter((e) => K.includes(e.name)).map((e) => [e.name, NovaScene.linesOf(e.build().components), KINDS[exKindOf(e)].lab ? NovaScene.settingsOf(e) : null]) : Object.entries(K);
      return sets.map(([name, parts, own]) => { app.setScene({ components: [], settings: {} }); const reply = { actions: [{ do: 'build', parts }, ...(own ? [{ do: 'scene', props: own }] : [])] }, wrong = app.novaCheck(reply); const note = app.novaAct(reply.actions); return [name, [...wrong, note, ...app.net.errors.map((e) => e.msg)].filter(Boolean)]; });
    }"""): ok(name, not wrong, wrong)
    ok("a rocket of its own design, flown by hand", page.evaluate("""() => {
      app.setScene({ components: [], settings: {} }); const r = { actions: [{ do: 'scene', props: { unit: 1e6, rate: 10 } }, { do: 'build', parts: ['P1 planet 0,0 which=earth', 'R1 rocket 0,-6.371 which=own pilot=hand design="cone d=3.7; sat m=10 d=3.4; sep; tank d=3.7 f=93; engine kind=kerovac; sep; tank d=3.7 f=396; engine kind=kero n=9; fins"'] }] };
      const wrong = app.novaCheck(r); app.novaAct(r.actions); const e = app.world.els?.get(app.scene.components.find((c) => c.type === 'rocket')?.id); return !wrong.length && e?.veh.stages.length === 3 && e.phase === 'pad' && e.p.pilot === 'hand'; }"""))
    page.evaluate("() => { app.setScene({ components: [], settings: {} }); WB.ai.set({ provider: 'gemini' }); WB.ai.setKey('gemini', 'not-a-key'); app.openNova(); }")
    answers[:] = [{"reply": "Here it is.", "actions": [{"do": "build", "parts": WRONG}]}, {"reply": "Here it is.", "actions": [{"do": "build", "parts": BUILD}, {"do": "run"}]}]
    page.fill("#nv-input", ASK); page.press("#nv-input", "Enter"); page.wait_for_function("() => !app.novaBusy")
    ok("what would not work goes back to it", len(asked) == 2 and "tried that out" in asked[1]["contents"][-1]["parts"][-1]["text"])
    ok("the second answer is built, and runs", page.evaluate("app.scene.components.length") >= len(BUILD) and page.evaluate("app.running"))
    ok("all of it is one undo step", page.evaluate("app.hIndex") == 0)
    ok("the chat is in the file, the key is not", page.evaluate("(() => { const s = JSON.stringify(app.serialize()); return s.includes('Here it is.') && !s.includes('not-a-key'); })()"))
    browser.close()
print(f"\n{len(bad)} wrong" if bad else "\nEverything is as it should be.")
sys.exit(bool(bad))
