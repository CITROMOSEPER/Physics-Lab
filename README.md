# Physics Lab

Build mechanisms and watch them move, in the browser: bars, wheels, gears, springs, dampers, ropes and motors, with
graphs of anything they do. A sibling of [Whiteboard](https://github.com/CITROMOSEPER/Whiteboard) and
[Circuit Lab](https://github.com/CITROMOSEPER/Circuit-Lab), in the same look. No build step and nothing to install:
plain scripts, so it opens straight from disk and can be served as it is.

## Features

- **Parts that join where they meet**, like wires do in Circuit Lab: draw a bar from joint to joint, put a pivot on its
  end, and it is a mechanism. Drag a joint and everything on it follows; with Alt, only one part does.
- **Real mechanics**: joints are exact (not springy), so a pendulum keeps its period and its energy. Contacts with
  friction and bounce, ropes over pulleys, end stops, and motors that can stall. `tests/run.py` compares it with formulas.
- **Parts**
  - *Bodies*: bar (also slotted), plate, block, wheel, gear, ring gear.
  - *Joints*: fixed pivot, pin, rail, weld, torsion spring.
  - *Drives*: motor (steady speed, swinging, steady torque), actuator, belt.
  - *Springs and forces*: spring (with damping, a shock absorber), damper, rope, force.
  - *Surroundings*: ground, pen (draws the path of a spot), text.
- **Pull on it while it runs**: take hold of any part with the pointer.
- **Graphs** of positions, speeds, forces, torques, power and energy; saved as a table (CSV) too.
- **See the forces**: bars and springs turn blue when pulled and red when pressed; arrows for speeds and forces (Settings).
- **The world**: gravity (Earth, Moon, Mars, Jupiter, none or your own, in any direction), air resistance, time step, speed.
- **22 examples** and built-in stickers of common mechanisms.
- From Whiteboard and Circuit Lab: gallery and stickers in a folder of yours, sync through your own Dropbox or Google
  Drive, share links and live boards, pictures and PDFs on the board, export to PNG, JPEG, WebP, BMP, SVG and PDF (every
  file opens again as the scene), paper sizes, groups, laser pointer, dark mode, touch and pen, fourteen languages.

## Running it

`python serve.py` and open <http://localhost:8768>, or open `index.html` from disk. `python build.py` makes `dist/`: one
self-contained HTML file, and the app as an installable website.

## How it works

| File | What it does |
| --- | --- |
| `js/physics.js` | The mechanics: exact joints with Runge–Kutta, then contacts and other one-sided forces as impulses |
| `js/parts.js` | Every part: its values, shape, drawing and what can be measured on it |
| `js/build.js` | Which parts meet where, and the mechanism that makes |
| `js/editor.js` | The board: drawing, dragging, snapping, touch |
| `js/graph.js` | The graph |
| `js/app.js` | The app around it |
| `js/examples.js` | The examples and the built-in stickers |
| `js/files.js`, `js/share.js` | Scene files (`.physlb`, readable JSON) and share links |
| `js/gallery.js`, `sync.js`, `p2p.js`, `live.js`, `picker.js`, `pdf.js`, `qr.js`, `io.js`, `lang.js` | From Whiteboard and Circuit Lab |

## Licence

MIT, see `LICENSE`. pdf.js has its own: `THIRD-PARTY-NOTICES.md`.
