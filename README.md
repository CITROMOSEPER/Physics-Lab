# Physics Lab

Build mechanisms and watch them move, in the browser: bars, wheels, gears, springs, dampers, ropes and motors, with
graphs of anything they do; pour water and sand on them, or work out the loads in a beam. Or set up an optical bench: lasers,
lenses, prisms, crystals, interferometers, solutions and a microscope. Build rockets and fly them to the Moon, run engines round their cycles, or see the
fields of magnets, coils and antennas. [Website](https://citromoseper.github.io/Physics-Lab-site/). A sibling of [Whiteboard](https://github.com/CITROMOSEPER/Whiteboard) and
[Circuit Lab](https://github.com/CITROMOSEPER/Circuit-Lab), in the same look. No build step and nothing to install:
plain scripts, so it opens straight from disk and can be served as it is.

## Features

- **Parts that join where they meet**, like wires do in Circuit Lab: draw a bar from joint to joint, put a pivot on its
  end, and it is a mechanism. Drag a joint and everything on it follows; with Alt, only one part does.
- **Real mechanics**: joints are exact (not springy), so a pendulum keeps its period and its energy. Contacts with
  friction and bounce, ropes over pulleys, end stops, and motors that can stall. `tests/run.py` compares it with formulas.
- **Parts**
  - *Bodies*: bar (also slotted), plate, block, wheel, gear, ring gear, and a **shape** of any outline, drawn by hand.
  - *Joints*: fixed pivot, pin, rail, roller support, clamp, weld.
  - *Drives*: motor (steady speed, swinging, steady torque), actuator, belt.
  - *Springs and forces*: spring (with damping, a shock absorber), torsion spring, damper, rope, force, spread load, moment.
  - *Materials*: water, oil, honey, sand, gravel, jelly, and a tap that pours them, opened and closed by its handle.
  - *Surroundings*: ground, pen (draws the path of a spot), text.
- **Water, sand and jelly** as thousands of particles that push the solid parts and are pushed by them, drawn at the start or poured in by hand while it runs: things float at about
  the right depth, water turns a wheel, sand heaps up. (Good to a few per cent, not exact as the joints are.)
- **Load analysis** (the arrow beside Run): for beams, frames and trusses at rest, the shear force, bending moment, normal force
  and deflection along every bar, and what each support holds; also with more supports than statics alone can solve. Drawn on
  the bars, or under each other in a window, with values under the pointer and as CSV.
- **Pull on it while it runs**: take hold of any part with the pointer.
- **Graphs** of positions, speeds, forces, torques, power and energy; saved as a table (CSV) too.
- **See the forces**: bars and springs turn blue when pulled and red when pressed; arrows for speeds and forces (Settings).
- **The world**: gravity (Earth, Moon, Mars, Jupiter, none or your own, in any direction), air resistance, time step, speed.
- **Optics**, as a kind of scene of its own (chosen when it is made; the parts of different kinds don't mix):
  - *Rays* through real glass with its dispersion: lenses with their errors, achromats, mirrors, prisms, gratings, fibers.
  - *Polarization*: polarizers, wave plates, calcite and quartz, Wollaston and Glan prisms, a magneto-optic rod (TGG, flint glass) in a magnet,
    Pockels and Kerr cells, and samples under stress in their real interference colors.
  - *Waves*: interferometers, resonators, thin films, slits, pinholes and discs, laser beams as wide as they really are.
  - *Solutions*: absorption spectra, a few reactions with their colors, indicators, sugar turning light.
  - *Instruments*: screen, detector, polarimeter, spectrometer, monochromator, and a microscope that shows what its aperture allows.
  - *Measurements*: a table written by hand or by going through a whole range, with its curve, a straight line through it, what comes of it, and CSV. A
    sheet on the board shows the curve; its window also says, step by step, how to measure it. In the examples it is done already.
  - *Easy to line up*: parts snap to whole millimetres, onto beams, and into line with each other; with Shift, to nothing.
  - What it is worked out with, and its limits: [docs/optics.md](docs/optics.md).
- **Space**, a kind of its own:
  - *Gravity between everything*: the Sun, the planets and moons with their real sizes, masses and turning, black holes, and rings of thousands of grains.
  - *Spacecraft* with planned burns (after a time, at the nearest or farthest point, at a height, when a planet is far enough ahead), and the way ahead
    drawn while you plan. Transfers are worked out for you; while it flies, you can steer.
  - *Rockets* put together in a workshop: tanks, a dozen engines (an ion engine too), solid boosters, stage and side separators, capsules, control modules, heat shields, nose
    cones, fairings, fins, landing legs, wheels, lattices, docking ports, steering jets, solar panels, parachutes. Every part goes anywhere, in any size; edges that meet hold.
    What doesn't touch is a rocket of its own. The stages can be put in any order, with a suggestion and warnings.
  - *Flown* by themselves into orbit, to the Moon, down to a landing or to another craft, or by you, from beside the rocket or on the map: throttle, turning, steering jets, stages, or
    a click on a part. Tanks that touch share their fuel; between others it is pumped, which moves the weight. The air pushes and heats: without a heat shield one burns up.
  - *Several at once*: they collide, break, meet and dock. A meeting is planned for you, or flown all the way, from the ground to the station.
  - *A game that goes on*: build and launch one rocket after another while the others fly, up to a space station. The way back asks where to: the last launch, the last event, a set time or
    the start, and says what would be deleted. A saved scene keeps all of it, and goes on where it was.
  - *Cheats* in the board's side panel: endless fuel, no air resistance, no heat, unbreakable.
  - Dropped stages fall, burn up or land again, and each can be watched. The instruments can be hidden (N), time runs faster on a press, and a landing or a crash ends with a report.
  - *Follow* any body or spacecraft, and the view stays with it.
  - *Seen from anywhere*: any body stays put, and the view can turn along with another: one button changes between that and the view from outside. Lagrange points (with the landscape that makes them), horseshoes, geostationary satellites.
- **Thermodynamics**, a kind of its own:
  - *Gases* under pistons and in tanks, valves between them, with p–V and T–s diagrams; boxes of up to 600 molecules that bounce for real.
  - *Engine cycles*: Otto, Diesel, Atkinson, Carnot, Stirling and gas turbine, also backward as refrigerators.
  - *Heat* through layers of walls (that store it too), by contact, flowing air and radiation; water that freezes and boils; heat pumps, thermostats, the Sun.
- **Fields**, a kind of its own:
  - *Electric and magnetic fields* of charges, electrodes, insulators, wires, coils, magnets and iron that fills up: field lines, potential, forces,
    capacitance and inductance, straight into the board or turned round it. A capacitor or a coil can be saved for Circuit Lab.
  - *Flying particles*: cathode ray tubes, cyclotrons, ion traps, mass spectrometers.
  - *Waves* with antennas, dishes, slits, lenses, waveguides and radiation patterns.
- What these three are worked out with, and their limits: [docs/space-heat-fields.md](docs/space-heat-fields.md).
- **235 examples** (59 in optics, 14 of them exercises of a materials lab; 49 in space, 42 in thermodynamics, 51 in fields) and built-in stickers.
- **Nova**, the AI that knows your scene (with your own key, Settings → AI): ask about the selected parts (Ask Nova in the
  selection bar) or the whole scene (menu → Nova, Ctrl B). It sees the scene and its live values, explains, reviews, and builds
  and changes things, as one undo step. In every kind of scene. What it wants to build is tried out
  off the board first, and goes back to it when it would not work. Its chats are kept in the scene's file.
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
| `js/grains.js` | Water, sand, jelly: particles moved by positions, and outlines cut into convex pieces |
| `js/loads.js` | The load analysis: bars as elastic beams (finite elements), diagrams on the board and in a window |
| `js/build.js` | Which parts meet where, and the mechanism that makes |
| `js/editor.js` | The board: drawing, dragging, snapping, touch |
| `js/graph.js` | The graph |
| `js/app.js` | The app around it |
| `js/examples.js` | The examples and the built-in stickers |
| `js/optics.js` | The light: rays, polarization, interference, diffraction, colors |
| `js/chem.js` | Solutions: spectra, equilibria, optical rotation |
| `js/optparts.js`, `js/optview.js`, `js/microscope.js` | The optical parts, the instruments and the light on the board |
| `js/bench.js` | Measurements: the table, sweeps, the fitted line |
| `js/optexamples.js`, `js/optrows.js` | The optics examples, and their measurements (written by `python tests/rows.py`) |
| `js/kinds.js` | The kinds of scene: what the app has to know about each one, and what the newer ones share |
| `js/space.js`, `js/thermo.js`, `js/fields.js` | Space, thermodynamics and fields: their parts, their world, their settings |
| `js/rocket.js`, `js/flight.js`, `js/flightdeck.js`, `js/workshop.js` | Rockets: their parts, stages and drawing; the view from beside one; its instruments; the workshop |
| `js/fieldsolve.js` | The solvers for fields: a grid for those that stand still, steps in time for waves |
| `js/spaceexamples.js`, `js/thermoexamples.js`, `js/fieldexamples.js` | Their examples |
| `js/nova.js` | Nova: the AI side panel, its chats, what it sees and the changes it makes (the same file in Physics Lab and Chemistry Lab) |
| `js/novascene.js` | What Nova knows of this app: its guide, how scenes are described and built, and trying them out |
| `js/ai.js`, `js/richtext.js` | From Circuit Lab: AI with your own key, and Nova's text with its maths |
| `js/files.js`, `js/share.js` | Scene files (`.physlb`, readable JSON) and share links |
| `js/gallery.js`, `sync.js`, `p2p.js`, `live.js`, `picker.js`, `pdf.js`, `qr.js`, `io.js`, `lang.js` | From Whiteboard and Circuit Lab |

## Licence

MIT, see `LICENSE`. pdf.js has its own: `THIRD-PARTY-NOTICES.md`.
