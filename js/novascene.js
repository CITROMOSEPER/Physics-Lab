'use strict';
// What Nova (js/nova.js) knows of Physics Lab: how a scene is described to it, how it builds one, and how what it builds is tried out
// before it goes on the board. Keep the guide in step with the app: names as the app shows them.

const NOVA_GUIDE = `PHYSICS LAB, THE APP (answer "how do I…" questions from this; name buttons and menu items exactly as here):
- Top left: the Menu button (three lines) and the scene's name (tap to rename). Top middle: the simulation bar: Run/Pause (Space), with a menu beside it in a mechanics scene (In motion, or Load analysis: shear force, bending moment and supports of beams at rest, with Diagrams), Single step (.), Back to the start (0), the speed slider, the time with the actual speed under it (orange when the computer can't keep up), Measurements (E, optics scenes), Graph (O), Parameters (I). Top right: Undo, Redo, Lock side to side (on a sheet of paper) and the zoom (tap for: Zoom in, Zoom out, Actual size, Fit to content, Lock zoom).
- The panels (the dock, the simulation bar, Parameters) can be dragged to any edge of the screen.
- The dock (bottom): Select (V), Move (H, or hold Space), Text (T), Add sticker (S), Laser pointer (L), Find a part (/), then every part by category. Tap a part, then the board, to put one down; parts with two ends are dragged from end to end. Mechanics keys: B bar, P shape, W wheel, K spring, A fixed pivot. Optics keys: Q laser, P polarizer, W wave plate, K crystal, B beam splitter, N lens, A screen, C cuvette, D detector. Space keys: P planet, N moon, U star, B black hole, C spacecraft, K rocket, D ring of dust, E comet. Thermodynamics keys: G cylinder, B tank, P pipe, X box of molecules, E engine cycle, A body, N heater, U surroundings, K heat path, W layer of a wall, Q heat pump, D thermometer. Fields keys: Q charge, E electrode, D insulator, Y shape, W wire, C coil, N magnet, K iron, P particles, B uniform field, A antenna, X field probe.
- A scene is of one kind, for good: mechanics, optics, space, thermodynamics or fields. New scene… (Shift N) asks What for. A grid step is 10 cm in mechanics and thermodynamics, 10 mm in optics and fields, and what the scene says in space (Parameters, A grid step is).
- Mechanics: things are built at the start; after it has moved, Back to the start (0) before building on. While it runs, things can be dragged with the mouse. Double-tap a part to edit its values, press and hold (or right-click) for its menu. With nothing selected, Parameters has the scene's settings: gravity (Earth, Moon, Mars, Jupiter, None), its direction, air resistance, time step, the size of the grains of water and sand.
- Optics: the bench can be changed at any time. Select a part to drag it, or type its place in mm in Parameters. Screens and instruments show their picture on a card beside them.
- Space: bodies start in orbit around whatever rules there (or with a speed of their own: drag the green arrow, or at rest). What is dashed is the way ahead; it follows while things are dragged. Select a spacecraft: Burns lists its burns (Add a burn, Transfer to a height…, Transfer to a body…); while it flies, Steer it now gives it small pushes. A spacecraft or body can be followed (select it, Follow, or Y; or The view follows, with nothing selected). A rocket stands on the nearest body; select it for Build it…, or double-click the building marked Workshop beside its launch pad (the rocket workshop: parts are dragged from the shelves onto the rocket and off it again; the chosen one has handles for its size and its values at the right; Undo, Redo, Duplicate, Delete, Start with nothing beside the drawing; its stages and what they can do) and Fly along (the view from beside it, with its controls: Launch or Separate the stage, Space; turn, A and D; throttle, W and S, Z full, X off; which piece to watch, in the list or with ]; Map, M, or by zooming far out; zooming in at a rocket on the map comes back; Take over, Let it land itself). Every spacecraft can be seen from beside it in the same way: zoom in at it, or Flight in the small bar at the top right, which also has slower (,) and faster (.). The flight instruments (highest and lowest point and when it is there, press the time to go on to there quickly; height, speed, the ball with the horizon, the ways to point, throttle, stages) are shown and hidden with the rocket button in the bar at the top (J). After a landing or a crash a report has Back to the launch. Pilot says who flies it. With nothing selected: A grid step is, Seen from (a body stays put), Turning along with, How far ahead, Arrows for pull and speed, Einstein's correction. The speed slider goes from real time to years a second.
- Thermodynamics: values can be changed while it runs (open a valve, change a weight, switch a contact). Ends of pipes, heat paths, walls and pumps join what they lie on; a heater or thermometer is put on a body. Cylinders and engine cycles show their p–V and T–S diagrams on a card (Diagram). With nothing selected: air temperature and pressure.
- Fields: change anything at any time. With nothing selected, Parameters has Field (Electric or Magnetic), Things are (Straight into the board, Round about the axis, Points in space), Depth into the board, Colors, Field lines, Lines of equal potential, Arrows, Force arrows; with antennas in it: the waves or their strength. Select an electrode for its capacitance, a coil for its inductance; Save it for Circuit Lab makes a circuit file with it.
- Selecting shows a bar at the top: Rotate left/right (Shift R / R), Mirror (M / Shift M), Group (G), Ungroup (Shift G), Copy, Duplicate (Ctrl D), Save as sticker, Ask Nova (the sparkle), Delete.
- Graph: select a part and press the wave beside a live value in Parameters; it opens below.
- Measurements (E): a table of values set and read, with its curve, a straight line through the points, "A whole range by itself" (Measure them all), Save as CSV. Many examples have theirs done already, on a sheet beside the bench, with How to measure it.
- Menu: New scene… (Shift N: an endless board or a sheet of paper), Examples… (of every kind of scene), Gallery (Ctrl G), Save to gallery (Ctrl S), Save as… (Ctrl Shift S, a .physlb file), Open from… (Ctrl O), Stickers… (Ctrl M), Copy, Paste, Export… (Ctrl E), Import… (Ctrl I: scenes, pictures and PDFs), Share link… (Ctrl L), Open share link… (Shift L), Nova (Ctrl B), Settings… (Ctrl P).
- Export… window: Format PNG, JPEG, WebP, BMP, SVG, PDF or CSV (the graph's numbers); What: Scene, Sheet, On screen or Selection; Look: In color or Black and white; Resolution 1×, 2×, 4×; Background: Light, Dark, Board or Transparent; Include: Grid, Pictures, The scene itself (every export can be opened again as the editable scene). Then Export.
- Share link…: the scene travels inside the link; it starts a live board others can join (QR code, room code), and Stop ends it.
- Settings: Appearance (theme, canvas color), Canvas (plain, dots or grid), Language, Scene, Sync (Dropbox or Google Drive for the gallery and stickers), AI (provider, key, model), Live boards, Other apps.
- Files: scenes are .physlb files; the gallery keeps them in a folder or in the browser; Ctrl S saves to the gallery.`;

/** Settings only the newer kinds of scenes have (js/kinds.js checks them). */
const KINDS_OWN = new Set(['unit', 'ahead', 'frame', 'turn', 'follow', 'outside', 'gentle', 'gr', 'paths', 'trails', 'pulls', 'T', 'p', 'flows', 'cut', 'deep', 'show', 'map', 'lines', 'equi', 'arrows', 'forces', 'dense', 'wave']);
const NOVA_KINDS = { mechanics: 'a MECHANICS', optics: 'an OPTICS', space: 'a SPACE', thermo: 'a THERMO', fields: 'a FIELDS' };
const NOVA_BUILD = {
  space: `SPACE (x right, y DOWN in grid steps; how many metres a step is, the scene’s setting unit says: set it with {"do": "scene", "props": {"unit": 1e6, "rate": 600}} so that the picture is some 10 to 60 steps wide). One point for each part: its middle.
  - Put the heaviest body at 0,0. Others start in orbit by themselves (start=orbit, a circle; e= and at=near or far make it an ellipse), around the body whose pull rules where they are. Distances: Earth’s radius 6371 km, Moon 384400 km from the Earth, 1 AU = 1.496e8 km; planets at 0.39, 0.72, 1, 1.52, 5.2, 9.6, 19.2, 30 AU. Sizes are true; small ones are drawn larger.
  - planet, moon and star have presets (which=mars) or which=own with M and R.
  - craft: plan="WHEN [VALUE] WAY [km/s]; …" are its burns. WHEN: t SECONDS (after the last one), near, far (points of its orbit), h KM (a height), ahead REF DEGREES (when that body is so far ahead of it). WAY: f forward, b backward, o outward, i inward, c into a circle (works out its speed itself). Example, to a higher orbit: plan="t 1200 f 2.4; far c". To the Moon from 300 km up: "ahead M1 116 f 3.107; near c".
  - craft with start=along keep=true holds its place beside a planet or moon with tiny pushes: at L1 between Earth and Moon (58 000 km from the Moon, 326 400 from the Earth) that takes next to nothing (left alone it slides off). The part lagrange, put on the moon or planet, marks L1 to L5; land=true draws the landscape around them.
  - rocket: put it on a planet’s surface. pilot=orbit flies itself to the height h (km), pilot=land comes down and lands, pilot=dock (with target=ANOTHER ROCKET’S ID) flies to that one and docks, also from the ground (both need a dock part and rcs jets), pilot=hand leaves it to the user. which=two|crew|reuse|boost|moon|small|lander|heavy|ship|explorer|single is a ready design; which=own design="PART key=value …; PART …" one of your own. Without capsule, control or probe nobody can steer it. Either a simple stack, its parts from the TOP DOWN:
    chute A=1100 (m²), cone d=3.7, capsule d=3.7 m=6 (t), sat m=5 d=3 kind=sat|scope|rover|module (payload), probe d=1.6 (steers without a crew), fairing d=4.4 (right above the payload: covers it, opens by itself above the air), shield d=3.7 (heat shield, right beneath the capsule), sep (everything beneath it is a stage of its own and drops off here; it has a fairing around the engine above it), tank d=3.7 f=100 (t of fuel), engine kind=kero|kerovac|giant|hydro|hydrobig|methane|methvac|spike|nuclear|small|smallvac|lander n=1 (beneath its tank; kerovac, methvac, nuclear, hydro, smallvac and lander are for space, weak at the ground), boost n=2 kind=solid|liquid d=2.5 f=150 s=120 (side boosters), adapter d=5 t=3.7 (from the wide part below to the narrow one above), truss d=2 l=4, solar (panels), rcs (jets: turns faster), grid (grid fins, just above a tank), fins, legs keep=0 (% of fuel kept: that stage lands by itself).
    The lowest stage needs more thrust than weight (kero 845 kN, giant 6770 kN each at the ground); a low orbit takes some 9 km/s of speed change from the Earth. plan="…" are its burns once in orbit, as a craft’s. To start it up there: start=orbit.
    Or anything, freely placed: design="v2; KIND X Y [r=DEGREES] [flip] [w=] [h=] [key=value]; … ! 2 / 1 0": the middle of each part in metres, y UP; edges that lie on each other join, what touches nothing is another rocket; after ! the stages, first to last, by the parts’ numbers from 0 (leave it out: it is worked out). Kinds: capsule (3.7 × 3.33), control (w h), chute (1.25 × 0.7), schute (0.5 × 1.4, side), shield (w h=0.3), sep (w h=0.35), ssep (0.35 × 1.6, holds a booster at the side), tank (w h fill=100), engine (kind n; kero is 1.6 high, kerovac 3.2, methane 3.1, giant 5.6, lander 1.8, ion 0.55), srb (w h t), cone and fairing (w h shape=ogive|cone|round), adapter (w below, t above, h), fins, grid, legs, rcs, solar (at a side; flip for the left one), wheel (0.9 × 1.1), truss (w h), dock (1.3 × 0.4, looks up; r=180 down), sat (w h kind m). Tanks that touch share their fuel; rovers are control + wheels.
    Scene settings cFuel (endless fuel), cAir (no air resistance), cHeat (nothing burns up), cHard (unbreakable) are cheats, only when asked for.
    Example: "R1 rocket 0,-6.371 which=own design=\"cone d=3.7; sat m=10 d=3.4; sep; tank d=3.7 f=93; engine kind=kerovac; sep; tank d=3.7 f=396; engine kind=kero n=9; fins\""
  Example: {"do": "build", "parts": ["P1 planet 0,0 which=earth", "K1 craft 6.8,0 plan=\"t 600 f 1; far c\""]}`,
  thermo: `THERMO (a grid step is 0.1 m; the board is only a plan: sizes on it don’t matter to the heat). Temperatures are in °C, pressures in kPa, volumes in L.
  - gas (a cylinder, 4 × 5 steps around its point; how=free, held or crank), tank (3.6 × 3.6), tmass (a body with a heat capacity; w and h are its size on the board, in m), bath (keeps its temperature).
  - pipe, hlink (a heat path), hwall (a layer of a wall), hpump (from its first end, cold, to its second, warm) and hengine (from hot to cold) have two points: an end that lies on a body or gas is joined to it, two ends at the same point are joined to each other; a free end of a hlink, hpump, hengine or pipe is in the air. For a wall: bath, hlink kind=flow h=7.7 A=10, hwall, hwall…, hlink kind=flow h=25 A=10, bath, end to end.
  - heater and tmeter are put on the body they belong to. engine and molbox stand alone. The diagram of a gas or engine is a card: cx, cy (its middle, in steps from the part), cs (its width); view=pV, Ts, both or none.
  Example: {"do": "build", "parts": ["M1 tmass 0,0 what=water m=0.25 T=90", "L1 hlink 1,0 6,0 kind=touch G=0.7"]} and {"do": "scene", "props": {"rate": 60}}`,
  fields: `FIELDS (a grid step is 10 mm; sizes in values are in mm). The board is a cut through things that go straight on into it (cut=flat, deep mm of them); cut=round turns everything about the line x = 0, for real coils, discs and balls: put them with their middle at x = 0; charges alone are points in space.
  - charge (q in nC), electrode (V, form=box w h, or form=round r, or form=ring r t; by=charge Q=0 is free metal), insulator (er), magnet (Br, way = where its north pole points, ° anticlockwise from the right), iron, wire (I out of the board), coil (N, I, w inside, h long, t thick), fshape (an outline of 3 or more points, mat=electrode, insulator, iron or magnet).
  - particle (what=electron…, V or v, way, n, fan, wide), zone (a uniform field: what=B with B in mT out of the board, or what=E). A metal part with pass=true lets particles through.
  - Waves: wsource (an antenna: f in GHz, ph), wline (straight waves; rot turns it), dish, electrodes as mirrors and walls with slits between them, insulators as lenses. Wavelength in mm = 300 / f. Keep the scene under 25 wavelengths wide.
  - fprobe shows the field at a point, fcut (two points) its curve on a card at cx, cy, floop and fpattern are circles of radius r.
  Example: {"do": "build", "parts": ["E1 electrode 0,-1 w=100 h=2 V=1000", "E2 electrode 0,1 w=100 h=2 V=0"]}`,
};

const NovaScene = {
  subject: 'physics',
  asks: { part: ['What does this do here?', 'Are its values right?', 'What forces act on it?'], scene: ['How does this scene work?', 'Why isn’t it working?', 'How do I export it as a PNG?'] },
  who: `You are ${NOVA_NAME}, the assistant inside Physics Lab, a physics simulator with five kinds of scenes: MECHANICS (rigid bodies in the plane, joints, gears, springs, ropes, collisions, friction, water and sand, beams) and OPTICS (real ray tracing with colors, polarization, interference and diffraction, and solutions in cuvettes), SPACE (gravity between stars, planets, spacecraft with planned burns, rockets), THERMO (thermodynamics: gases under pistons, valves, molecules, engine cycles, heat through walls, heat pumps) and FIELDS (electric and magnetic fields of charges, electrodes, coils, magnets and iron; flying particles; waves and antennas). You sit beside the user like a knowledgeable friend: you see their scene (a picture of their view with each part's name tagged in magenta, plus a list of every part with its values, places and live values) and you can work on it.`,
  settings: 'g (gravity, m/s²: 9.81 Earth, 1.62 Moon, 0 none), gdir (its direction, ° from straight down), air (air resistance), rate (speed: 0.1 is slow motion), dt (time step, s), grain (size of the grains of water and sand, m). In optics: medium (air or water), ghosts (true: weak reflections too), pol (true: draws the polarization). In space: unit (metres in a grid step: 1e5, 1e6, 1e7, 1e8, 1e9, 1e10, 1.496e10 = 0.1 AU, 1.496e11 = 1 AU, 1.496e12, 3.0857e19 = 1000 parsecs), rate (seconds for each second: 600 near a planet, 864000 among planets), ahead (days shown ahead, 0 automatic), frame (the ref of the body it is seen from), turn (the ref of the body it turns along with), follow (the ref of what the view stays with), outside (true: watched from outside for now, though frame and turn are set; the user changes over with From outside and Turning along at the top), gentle (true: launches, burns and landings run slowly enough to watch), gr (true: Einstein’s correction). In thermo: T (air, °C), p (air, kPa), rate (1 for gases, 60 to 7200 for heat). In fields: cut (auto, flat, round, point), deep (mm into the board), show (auto, E, B), map (none, pot, str), lines, equi, arrows, forces (true or false), dense (how many lines), wave (now or mean), rate (about 4e-10 for waves, 1e-9 to 1e-7 for particles).',
  checked: (s, kind) => sceneSettings(s, kind),
  sceneValue(k, v) {
    if (KINDS_OWN.has(k)) return [k, k === 'unit' && typeof v === 'string' && !Number.isFinite(+v) ? KINDS.space.UNITS.find((u) => u[1] === v)?.[0] : typeof v === 'string' && Number.isFinite(+v) && v.trim() ? +v : v === 'true' ? true : v === 'false' ? false : v];
    k = String(k).toLowerCase(); k = { gravity: 'g', speed: 'rate', timestep: 'dt', airresistance: 'air' }[k] || k;
    if (k === 'medium') return ['air', 'water'].includes(v) ? [k, v] : null;
    if (k === 'ghosts' || k === 'pol') return [k, v === true || v === 'true'];
    return ['g', 'gdir', 'air', 'rate', 'dt', 'grain', 'rays'].includes(k) && Number.isFinite(+v) ? [k, +v] : null;
  },
  /** An empty board can still become either kind of scene. */
  open: (app) => !app.scene.components.some((c) => kindOf(c.type)),
  typeOf: (t) => { const k = NovaValues.typeByName(t); return k && !TYPES[k].hidden && !TYPES[k].sheet ? k : null; },
  head(app) {
    const s = app.scene.settings, o = app.optics, own = app.lab; if (own && !this.open(app)) return [`It is ${NOVA_KINDS[app.scene.kind]} scene. Only parts for that can be put in it.`, `Coordinates are grid steps, x right, y DOWN. Its settings: ${JSON.stringify(s)}.`];
    return [this.open(app) ? 'It is empty: it can still become a scene of any kind (MECHANICS, OPTICS, SPACE, THERMO, FIELDS), by the parts you put in it.' : `It is ${o ? 'an OPTICS' : 'a MECHANICS'} scene. Only parts for ${o ? 'optics' : 'mechanics'} can be put in it.`,
      `Coordinates are grid steps of ${o ? '10 mm' : '10 cm (0.1 m)'}, x right, y DOWN. ` + (o ? `Medium: ${s.medium}.` : `The live values are in SI units, with their y UPWARDS from 0,0 in metres. Gravity ${s.g} m/s²${s.gdir ? `, turned by ${s.gdir}°` : ''}, air ${s.air}, speed ${s.rate}×, time step ${s.dt} s.`)];
  },
  /** What a part is joined to. */
  about(app, c, el, refs) {
    if (app.optics || !app.net?.joints) return [];
    const with_ = new Set(); for (const J of app.net.joints) if (J.els.some((e) => e.c.id === c.id) || (Math.abs(J.x - c.x) < NEAR && Math.abs(J.y - c.y) < NEAR && TYPES[c.type].small)) for (const e of J.els) if (e.c.id !== c.id) with_.add(refs.get(e.c) || '?');
    return with_.size ? ['joined to ' + [...with_].join(', ')] : [];
  },
  building(app) {
    const o = app.optics, both = this.open(app);
    return [
      'BUILDING. {"do": "build", "parts": ["REF TYPE POINT [POINT …] KEY=VALUE KEY=VALUE", …]}  one line for each part, all new parts in one "build".',
      `  POINT is where it goes, in grid steps: "x,y" (x right, y DOWN: what is higher up has a smaller y); or, for a second point, "+dx,dy" from the one before, or "LENGTH<ANGLE" from the one before (degrees anticlockwise from the right: 5<90 is 5 steps up); or a point of another part: "B1" or "B1.1" its first, "B1.2" its second, "B1.mid" its middle. Turn a part with rot=DEGREES (clockwise). Values are in the units of the list below; a unit may be written (0.5kg, 30cm). Quote a value with spaces: text="Two\\nlines". Give new parts names that are not taken. Put the scene near 0,0, or beside what is there, not over it.`,
      ...(app.scene.kind === 'mechanics' || both ? [
        `MECHANICS (a grid step is 0.1 m, so 5 steps are 0.5 m; but sizes in values, like r, w and h, are in METRES). Parts join where their ends MEET, at exactly the same point (that is what "B1.2" is for):
  - The end of a bar, spring, rope … that lies on another part's end, or anywhere on a bar, block, wheel, plate or gear, is pinned to it there: they turn about it. A block's, wheel's or gear's point is its MIDDLE. Two parts that only lie over each other, without an end there, need a "pin" where they should be joined (a wheel under a cart: put its middle on the cart, and a pin there).
  - "anchor" pins to the board what lies there; "motor" turns the wheel, gear or bar at its point and holds it to the board too (no anchor needed there); "weld" makes the parts that meet there one; "clamp" builds a bar's end into the wall; "roller" supports it; "rail" is a guide: joints on it slide along it. A free end of a spring, damper, rope or actuator is held by the board.
  - A linkage: give each bar its two points, and use the same points for the bars that meet. Bars don't collide unless hits=true.
  - Things fall: whatever is not held needs a "ground" (from point to point; its line is its surface) under it. A block of height h stands on the ground at y when its middle is at y − h/0.2; a wheel at y − r/0.1.
  - Gears mesh when they have the same mod and their middles are (n1 + n2)·mod/2 metres apart, so (n1 + n2)·mod·5 steps; a gear inside a "ring" gear (n_ring − n)·mod·5 steps from its middle. Each needs a motor or an anchor in its middle. A belt goes from the middle of one wheel or gear to another's.
  - Shapes, water, sand and jelly are outlines: three or more points. A tank is a fixed=true shape with a hollow.
  Example, a pendulum:  {"do": "build", "parts": ["A1 anchor 0,0", "B1 bar A1 8<-60 m=0.1", "W1 wheel B1.2 r=0.08 m=2 color=Red"]}
  Example, a crank and a piston on a rail:  {"do": "build", "parts": ["S1 rail 4,0 11,0", "B1 bar 0,0 2<50 color=Orange", "M1 block 8.12,0 w=0.22 h=0.26 hits=false", "B2 bar B1.2 M1", "D1 motor 0,0 rpm=60"]}`] : []),
      ...(o || both ? [
        `OPTICS (a grid step is 10 mm; sizes in values are in mm). Every part has one point: the middle of where the light meets it. Light sources shine to the RIGHT (+x) with rot=0; rot turns clockwise, so rot=90 shines down. Put the parts of a bench on one line, y the same, from left to right in the order the light meets them, 3 to 10 steps apart, and close enough for the light to hit them (mind their diameters).
  - Lenses, polarizers, wave plates, filters, gratings, slits stand across a beam that goes right with rot=0. A lens with focal length f mm images at f after it: f/10 steps. For a sharp image 1/f = 1/a + 1/b.
  - Mirrors reflect on their left side with rot=0 (straight back). A beam from the left goes UP from a mirror with rot=45, DOWN with rot=-45. A splitter lets a part on, and sends the rest up (a cube, rot=0).
  - Polarization angles a are from level, anticlockwise: a=0 passes level, a=90 upright. A laser is polarized along its a (90 at first).
  - Screens and instruments end the line: detector (power P), screen (a picture; its card is placed with cx, cy, sized with cs), spectrometer, polarimeter.
  Example, two polarizers:  {"do": "build", "parts": ["L1 laser 0,0 P=5 a=90", "P1 polarizer 4,0 a=90", "P2 polarizer 8,0 a=30", "D1 detector 12,0"]}`] : []),
      ...Object.keys(NOVA_BUILD).filter((k) => both || app.scene.kind === k).map((k) => NOVA_BUILD[k]),
      '  When the user wants something that is among the KNOWN SCENES below, start from that one. Before you answer, go through your lines in "work" once more: does every part that should join another share its point, is everything held or standing on something, does the light hit every part?',
    ].join('\n');
  },
  changing: ['  {"do": "move", "ref": REF, "to": "x,y"}  moves its first point there (or "by": "dx,dy"), the whole part with it.  {"do": "shape", "ref": REF, "points": ["x,y", "5<30"]}  gives it new points.  {"do": "rotate", "ref": REF, "rot": DEGREES}  sets how far it is turned.'],
  types(app) {
    const o = app.optics, both = this.open(app), T = Object.values(TYPES).filter((d) => !d.hidden && !d.sheet && (both || !kindOf(d.type) || kindOf(d.type) === app.scene.kind));
    const say = (k, L) => (L.length ? `PART TYPES${k} (type, name, values with what they are at first, live values):\n` + NovaValues.list(L.map((d) => ({ ...d, desc: d.desc + this.points(d) }))) : '');
    return both ? Object.keys(KINDS).map((k) => say(` FOR ${k.toUpperCase()}`, T.filter((d) => (kindOf(d.type) || 'mechanics') === k))).join('\n') : say('', T);
  },
  points: (d) => (d.drawn ? ' [3 or more points]' : d.type === 'rope' ? ' [2 points, and any pulleys’ middles between them]' : d.pts ? ` [${d.pts.length + 1} points]` : ' [1 point]'),
  /* Examples as lines. */
  KNOWN: ['Crank and piston', 'Four-bar linkage', 'Scotch yoke', 'Gear train', 'Planetary gears', 'Belt and flywheel', 'Lens and image', 'Telescope', 'Turning polarizer (Malus)', 'Quarter and half wave plates', 'Two slits', 'Michelson interferometer', 'Rainbow from a prism', 'Beam expander',
    'Inner planets', 'Earth and Moon', 'Up to a higher orbit', 'To the Moon', 'Into orbit', 'A rocket of your own', 'Down onto the Moon', 'Launch, then to the Moon', 'Locked between the Earth and the Moon', 'Two stars, one planet', 'Heating at constant pressure', 'Two tanks and a valve', 'Petrol engine', 'Refrigerator', 'Insulated wall', 'Coffee gets cold', 'Plate capacitor', 'A long coil', 'Electromagnet', 'Cathode ray tube', 'Dish antenna', 'Phased array', 'Two slits for microwaves'],
  linesOf(list) {
    const n = {}, num = (v) => +(+v).toFixed(3), refs = new Map(); { const m = {}; for (const c of list) { const pre = TYPES[c.type].prefix || 'X'; if (!TYPES[c.type].annotation && !TYPES[c.type].sheet) refs.set(c.id, pre + (m[pre] = (m[pre] || 0) + 1)); } }
    return list.filter((c) => !TYPES[c.type].annotation && !TYPES[c.type].sheet).map((c) => {
      const d = TYPES[c.type], pre = d.prefix || 'X', ref = pre + (n[pre] = (n[pre] || 0) + 1), P = pointsOf(c).map((p) => p.map(num).join());
      const props = d.props.filter((p) => c.props[p.key] !== undefined && c.props[p.key] !== p.def).map((p) => (p.key === 'design' ? `design="${c.props.design}"` : p.key === 'plan' ? `plan="${String(c.props.plan).replace(/(ahead )(\S+)/g, (q, a, b) => a + (refs.get(b) || b))}"` : `${p.key}=${c.props[p.key]}`));
      return [ref, c.type, ...P, ...(c.rot ? [`rot=${num(c.rot)}`] : []), ...props].join(' ');
    });
  },
  /** What an example of the newer kinds sets for its scene, bodies by their refs. */
  settingsOf(e) { const d = e.build(), s = { ...d.settings }, n = {}; for (const c of d.components) { const pre = TYPES[c.type].prefix || 'X', ref = pre + (n[pre] = (n[pre] || 0) + (TYPES[c.type].annotation ? 0 : 1)); for (const k of ['frame', 'turn']) if (s[k] === c.id) s[k] = ref; } return s; },
  known(app) {
    const both = this.open(app);
    return 'KNOWN SCENES (they work; each part, between bars, is a line for "parts"):\n' + EXAMPLES.filter((e) => (this.KNOWN.includes(e.name) || (exKindOf(e) === 'mechanics' && ['Swinging', 'Springs and dampers', 'Falling, rolling and sliding', 'Loads on beams'].includes(e.group))) && (both || exKindOf(e) === app.scene.kind)).map((e) => ({ e, L: this.linesOf(e.build().components) })).filter(({ L }) => L.length < 26).map(({ e, L }) => `${e.name} (${e.desc}): ${L.join(' | ')}${KINDS[exKindOf(e)].lab ? ` — scene ${JSON.stringify(this.settingsOf(e))}` : ''}`).join('\n');
  },

  /* ---------- building ---------- */
  /** "x,y", "+dx,dy", "5<30", "B1.2" -> [x, y], or null. */
  spot(w, prev, find) {
    const s = String(w).trim().replace(/^\((.*)\)$/, '$1').replace(/−/g, '-'), N = '-?(?:\\d+\\.?\\d*|\\.\\d+)';
    let m = s.match(new RegExp(`^(${N}),(${N})$`)); if (m) return [+m[1], +m[2]];
    m = s.match(new RegExp(`^\\+(${N}),\\+?(${N})$`)); if (m) return prev ? [prev[0] + +m[1], prev[1] + +m[2]] : null;
    m = s.match(new RegExp(`^(${N})<(${N})$`)); if (m) { const a = (+m[2] * Math.PI) / 180; return prev ? [prev[0] + +m[1] * Math.cos(a), prev[1] - +m[1] * Math.sin(a)] : null; }
    m = s.match(/^(.+?)(?:\.(\d+|mid|start|end))?$/); const c = m && find(m[1]); if (!c) return null;
    const P = pointsOf(c), k = m[2];
    if (k === 'mid') return [P.reduce((q, p) => q + p[0], 0) / P.length, P.reduce((q, p) => q + p[1], 0) / P.length];
    return P[k === 'end' ? P.length - 1 : k && k !== 'start' ? +k - 1 : 0] || null;
  },
  /** The points of a part of this type, from the words that say where; says what is wrong. */
  spots(p, find, problems) {
    const d = TYPES[p.type], P = [];
    for (const w of p.words) { const q = this.spot(w, P[P.length - 1], find); if (!q) { problems.push(`${p.ref}: “${w}” is no point (the part it names must come before it)`); return null; } P.push(q.map((v) => +v.toFixed(4))); }
    if (!P.length) { problems.push(`${p.ref}: where to put it is missing`); return null; }
    const n = d.pts ? d.pts.length + 1 : 1;
    if (d.drawn ? P.length < 3 : p.type === 'rope' ? P.length < 2 : P.length !== n) { problems.push(`${p.ref}: a ${p.type} needs ${d.drawn ? 'three or more points' : p.type === 'rope' ? 'two or more points' : n + (n > 1 ? ' points' : ' point')}, not ${P.length}`); if (P.length < 2 && d.pts) return null; if (!d.pts) P.length = 1; }
    if (!d.drawn && P.some((q, i) => i && dist2(q, P[i - 1]) < 1e-3)) { problems.push(`${p.ref}: two of its points are the same`); return null; }
    return P;
  },
  put(app, S, parts, find, made, problems) {
    const first = parts.find((p) => kindOf(p.type));
    if (first && !S.components.some((c) => kindOf(c.type))) { S.kind = kindOf(first.type); if (KINDS[S.kind].lab) S.settings = sceneSettings({}, S.kind); }
    for (const p of parts) {
      const d = TYPES[p.type];
      if (kindOf(p.type) && kindOf(p.type) !== (S.kind || 'mechanics')) { problems.push(`${p.ref}: a ${p.type} belongs in ${NOVA_KINDS[kindOf(p.type)]} scene, and this is ${NOVA_KINDS[S.kind || 'mechanics']} one`); continue; }
      const P = this.spots(p, find, problems); if (!P) continue;
      const c = { id: uid(), type: p.type, x: P[0][0], y: P[0][1], props: defaultProps(p.type) };
      if (d.pts) c.q = P.slice(1).map(([a, b]) => [+(a - P[0][0]).toFixed(5), +(b - P[0][1]).toFixed(5)]);
      if (p.type === 'rope') c.props.over = c.q.length - 1;
      for (const [k, v] of Object.entries(p.props)) if (/^(rot|angle|turn)$/i.test(k) && !NovaValues.prop(p.type, k)) { if (Number.isFinite(parseFloat(v))) c.rot = norm180(parseFloat(v)); else problems.push(`${p.ref}: rot can’t be “${v}”`); } else NovaValues.put(c, k, v, p.ref, problems);
      if (d.prefix) c.name = p.ref;
      S.components.push(c); made.set(p.ref, c);
    }
  },
  setSpecial(c, k, v) { if (k !== 'rot' || !Number.isFinite(parseFloat(v))) return false; c.rot = norm180(parseFloat(v)); return true; },
  act(app, S, what, a, c, find, problems) {
    if (what === 'move') {
      const by = a.by !== undefined ? this.spot(Array.isArray(a.by) ? a.by.join() : String(a.by).replace(/^\+/, ''), null, () => null) : null, to = by ? [c.x + by[0], c.y + by[1]] : this.spot(Array.isArray(a.to) ? a.to.join() : a.to, [c.x, c.y], find);
      if (!to) { problems.push(`where to move ${a.ref} is not clear`); return false; }
      [c.x, c.y] = to; return true;
    }
    if (what === 'shape' || what === 'points') { const P = this.spots({ ref: a.ref, type: c.type, words: [].concat(a.points ?? a.to ?? []).map((w) => (Array.isArray(w) ? w.join() : w)) }, find, problems); if (!P) return false; [c.x, c.y] = P[0]; if (TYPES[c.type].pts) c.q = P.slice(1).map(([x, y]) => [x - P[0][0], y - P[0][1]]); if (c.type === 'rope') c.props.over = c.q.length - 1; return true; }
    if (what === 'rotate') { const r = a.rot !== undefined ? +a.rot : (c.rot || 0) + (+a.by || (+a.turns || 1) * 90); if (!Number.isFinite(r)) return false; c.rot = norm180(r); return true; }
    problems.push(`“${what}” is nothing that can be done`); return false;
  },

  /* ---------- trying it out ---------- */
  /** The scene as it would be, at work for a moment, off the board: what goes wrong with the parts in `mine`. */
  tryOut(S, mine, name) {
    const out = [];
    if (S.kind === 'optics') {
      let w; try { w = new OpticsWorld(S); w.ready(0); } catch (e) { return [`the light can’t be followed: ${e.message}`]; }
      if (w.error) out.push(`the light can’t be followed: ${w.error}`);
      const lit = S.components.some((c) => TYPES[c.type].cat === 'Light sources' || c.type === 'microscope');
      if (!lit) out.push('there is no light source (unless that is meant)');
      else for (const el of w.els.values()) if (el.c.type === 'detector' && mine.has(el.c.id)) { let P = 1; try { P = TYPES.detector.measures.find((m) => m.key === 'P').get(el, w); } catch { /* not now */ } if (!(P > 1e-9)) out.push(`no light reaches ${name(el.c.id)}: check that every part is on the beam and turned the right way (unless that is meant)`); }
      return out;
    }
    if (KINDS[S.kind]?.lab) {
      let w; try { w = new KINDS[S.kind].World({ ...S, settings: sceneSettings(S.settings, S.kind) }); w.ready(0); w.budget = 250; const T = w.settings.rate * 6, t0 = performance.now(); let d = 0; if (w.moving) while (d < T && performance.now() - t0 < 500 && !w.error) { const q = w.advance(T / 12); if (!(q > 0)) break; d += q; } } catch (e) { return [`it can’t be worked out: ${e.message}`]; }
      if (w.error) out.push(w.error); for (const e of w.errors) if (!e.places.length || e.places.some((p) => mine.has(p.id))) out.push(`${e.msg} (unless that is meant)`);
      return out;
    }
    let net; try { net = buildWorld(S); } catch (e) { return [`it can’t be worked out: ${e.message}`]; }
    for (const e of net.errors) if (!e.places.length || e.places.some((p) => mine.has(p.id))) out.push(e.places.length ? `${name(e.places[0].id)}: ${e.msg.replace(/^[^:]+: /, '')}` : e.msg);
    const gears = S.components.filter((c) => TYPES[c.type].gear);
    for (let i = 0; i < gears.length; i++) for (let j = i + 1; j < gears.length; j++) {
      let [a, b] = [gears[i], gears[j]]; if (!mine.has(a.id) && !mine.has(b.id)) continue; if (TYPES[b.type].inner) [a, b] = [b, a];
      const inner = TYPES[a.type].inner, want = inner ? gearR(a) - gearR(b) : gearR(a) + gearR(b), d = dist2([a.x, a.y], [b.x, b.y]);
      if (d < 0.05 || meshes(a, b) || Math.abs(d - want) > want * 0.25) continue;
      out.push(`${name(a.id)} and ${name(b.id)} don’t mesh: ${Math.abs(a.props.mod - b.props.mod) > 1e-9 ? 'their mod differs' : `their middles are ${d.toFixed(2)} steps apart, and it must be ${want.toFixed(2)}`} (unless that is meant)`);
    }
    if (out.length) return out;
    const w = net.world, y0 = new Map(w.bodies.map((b) => [b, b.y])), t0 = performance.now(), low = Math.min(...w.bodies.map((b) => b.y), 0);
    let early = null;
    while (w.t < 2 && performance.now() - t0 < 400) { if (!w.step()) break; if (!early && w.t > 0.05) early = w.bodies.filter((b) => !b.fixed && Math.hypot(b.vx, b.vy) > 25); }
    if (w.error) { out.push(`it fails after ${w.t.toFixed(2)} s: ${w.error}`); return out; }
    const own = (b) => b.c && mine.has(b.c.id);
    for (const b of (early || []).filter(own).slice(0, 4)) out.push(`${name(b.c.id)} is thrown off at once: it lies inside another part that it collides with (unless that is meant)`);
    if (!out.length) for (const b of w.bodies.filter(own)) if (!b.fixed && y0.get(b) - b.y > 5 && b.y < low - 3) { out.push(`${name(b.c.id)} falls off the board: nothing holds it, and there is no ground under it (unless that is meant)`); if (out.length > 4) break; }
    return out;
  },
};
