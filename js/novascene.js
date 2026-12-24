'use strict';
// What Nova (js/nova.js) knows of Physics Lab: how a scene is described to it, how it builds one, and how what it builds is tried out
// before it goes on the board. Keep the guide in step with the app: names as the app shows them.

const NOVA_GUIDE = `PHYSICS LAB, THE APP (answer "how do I…" questions from this; name buttons and menu items exactly as here):
- Top left: the Menu button (three lines) and the scene's name (tap to rename). Top middle: the simulation bar: Run/Pause (Space), with a menu beside it in a mechanics scene (In motion, or Load analysis: shear force, bending moment and supports of beams at rest, with Diagrams), Single step (.), Back to the start (0), the speed slider, the time with the actual speed under it (orange when the computer can't keep up), Measurements (E, optics scenes), Graph (O), Parameters (I). Top right: Undo, Redo, Lock side to side (on a sheet of paper) and the zoom (tap for: Zoom in, Zoom out, Actual size, Fit to content, Lock zoom).
- The panels (the dock, the simulation bar, Parameters) can be dragged to any edge of the screen.
- The dock (bottom): Select (V), Move (H, or hold Space), Text (T), Add sticker (S), Laser pointer (L), Find a part (/), then every part by category. Tap a part, then the board, to put one down; parts with two ends are dragged from end to end. Mechanics keys: B bar, P shape, W wheel, K spring, A fixed pivot. Optics keys: Q laser, P polarizer, W wave plate, K crystal, B beam splitter, N lens, A screen, C cuvette, D detector.
- A scene is either mechanics or optics, for good: New scene… (Shift N) asks What for. A grid step is 10 cm in mechanics, 10 mm in optics.
- Mechanics: things are built at the start; after it has moved, Back to the start (0) before building on. While it runs, things can be dragged with the mouse. Double-tap a part to edit its values, press and hold (or right-click) for its menu. With nothing selected, Parameters has the scene's settings: gravity (Earth, Moon, Mars, Jupiter, None), its direction, air resistance, time step, the size of the grains of water and sand.
- Optics: the bench can be changed at any time. Select a part to drag it, or type its place in mm in Parameters. Screens and instruments show their picture on a card beside them.
- Selecting shows a bar at the top: Rotate left/right (Shift R / R), Mirror (M / Shift M), Group (G), Ungroup (Shift G), Copy, Duplicate (Ctrl D), Save as sticker, Ask Nova (the sparkle), Delete.
- Graph: select a part and press the wave beside a live value in Parameters; it opens below.
- Measurements (E): a table of values set and read, with its curve, a straight line through the points, "A whole range by itself" (Measure them all), Save as CSV. Many examples have theirs done already, on a sheet beside the bench, with How to measure it.
- Menu: New scene… (Shift N: an endless board or a sheet of paper), Examples… (mechanics and optics), Gallery (Ctrl G), Save to gallery (Ctrl S), Save as… (Ctrl Shift S, a .physlb file), Open from… (Ctrl O), Stickers… (Ctrl M), Copy, Paste, Export… (Ctrl E), Import… (Ctrl I: scenes, pictures and PDFs), Share link… (Ctrl L), Open share link… (Shift L), Nova (Ctrl B), Settings… (Ctrl P).
- Export… window: Format PNG, JPEG, WebP, BMP, SVG, PDF or CSV (the graph's numbers); What: Scene, Sheet, On screen or Selection; Look: In color or Black and white; Resolution 1×, 2×, 4×; Background: Light, Dark, Board or Transparent; Include: Grid, Pictures, The scene itself (every export can be opened again as the editable scene). Then Export.
- Share link…: the scene travels inside the link; it starts a live board others can join (QR code, room code), and Stop ends it.
- Settings: Appearance (theme, canvas color), Canvas (plain, dots or grid), Language, Scene, Sync (Dropbox or Google Drive for the gallery and stickers), AI (provider, key, model), Live boards, Other apps.
- Files: scenes are .physlb files; the gallery keeps them in a folder or in the browser; Ctrl S saves to the gallery.`;

const NovaScene = {
  subject: 'physics',
  asks: { part: ['What does this do here?', 'Are its values right?', 'What forces act on it?'], scene: ['How does this scene work?', 'Why isn’t it working?', 'How do I export it as a PNG?'] },
  who: `You are ${NOVA_NAME}, the assistant inside Physics Lab, a physics simulator with two kinds of scenes: MECHANICS (rigid bodies in the plane, joints, gears, springs, ropes, collisions, friction, water and sand, beams) and OPTICS (real ray tracing with colors, polarization, interference and diffraction, and solutions in cuvettes). You sit beside the user like a knowledgeable friend: you see their scene (a picture of their view with each part's name tagged in magenta, plus a list of every part with its values, places and live values) and you can work on it.`,
  settings: 'g (gravity, m/s²: 9.81 Earth, 1.62 Moon, 0 none), gdir (its direction, ° from straight down), air (air resistance), rate (speed: 0.1 is slow motion), dt (time step, s), grain (size of the grains of water and sand, m). In optics: medium (air or water), ghosts (true: weak reflections too), pol (true: draws the polarization).',
  checked: (s, kind) => sceneSettings(s, kind),
  sceneValue(k, v) {
    k = String(k).toLowerCase(); k = { gravity: 'g', speed: 'rate', timestep: 'dt', airresistance: 'air' }[k] || k;
    if (k === 'medium') return ['air', 'water'].includes(v) ? [k, v] : null;
    if (k === 'ghosts' || k === 'pol') return [k, v === true || v === 'true'];
    return ['g', 'gdir', 'air', 'rate', 'dt', 'grain', 'rays'].includes(k) && Number.isFinite(+v) ? [k, +v] : null;
  },
  /** An empty board can still become either kind of scene. */
  open: (app) => !app.scene.components.some((c) => kindOf(c.type)),
  typeOf: (t) => { const k = NovaValues.typeByName(t); return k && !TYPES[k].hidden && !TYPES[k].sheet ? k : null; },
  head(app) {
    const s = app.scene.settings, o = app.optics;
    return [this.open(app) ? 'It is empty: it can still become a mechanics scene (coordinates in steps of 10 cm) or an optics one (steps of 10 mm), by the parts you put in it.' : `It is ${o ? 'an OPTICS' : 'a MECHANICS'} scene. Only parts for ${o ? 'optics' : 'mechanics'} can be put in it.`,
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
      ...(!o || both ? [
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
      '  When the user wants something that is among the KNOWN SCENES below, start from that one. Before you answer, go through your lines in "work" once more: does every part that should join another share its point, is everything held or standing on something, does the light hit every part?',
    ].join('\n');
  },
  changing: ['  {"do": "move", "ref": REF, "to": "x,y"}  moves its first point there (or "by": "dx,dy"), the whole part with it.  {"do": "shape", "ref": REF, "points": ["x,y", "5<30"]}  gives it new points.  {"do": "rotate", "ref": REF, "rot": DEGREES}  sets how far it is turned.'],
  types(app) {
    const o = app.optics, both = this.open(app), T = Object.values(TYPES).filter((d) => !d.hidden && !d.sheet && (both || !kindOf(d.type) || (kindOf(d.type) === 'optics') === o));
    const say = (k, L) => (L.length ? `PART TYPES${k} (type, name, values with what they are at first, live values):\n` + NovaValues.list(L.map((d) => ({ ...d, desc: d.desc + this.points(d) }))) : '');
    return both ? say(' FOR MECHANICS', T.filter((d) => !d.optics)) + '\n' + say(' FOR OPTICS', T.filter((d) => d.optics)) : say('', T);
  },
  points: (d) => (d.drawn ? ' [3 or more points]' : d.type === 'rope' ? ' [2 points, and any pulleys’ middles between them]' : d.pts ? ` [${d.pts.length + 1} points]` : ' [1 point]'),
  /* Examples as lines. */
  KNOWN: ['Crank and piston', 'Four-bar linkage', 'Scotch yoke', 'Gear train', 'Planetary gears', 'Belt and flywheel', 'Lens and image', 'Telescope', 'Turning polarizer (Malus)', 'Quarter and half wave plates', 'Two slits', 'Michelson interferometer', 'Rainbow from a prism', 'Beam expander'],
  linesOf(list) {
    const n = {}, num = (v) => +(+v).toFixed(3);
    return list.filter((c) => !TYPES[c.type].annotation && !TYPES[c.type].sheet).map((c) => {
      const d = TYPES[c.type], pre = d.prefix || 'X', ref = pre + (n[pre] = (n[pre] || 0) + 1), P = pointsOf(c).map((p) => p.map(num).join());
      const props = d.props.filter((p) => c.props[p.key] !== undefined && c.props[p.key] !== p.def).map((p) => `${p.key}=${c.props[p.key]}`);
      return [ref, c.type, ...P, ...(c.rot ? [`rot=${num(c.rot)}`] : []), ...props].join(' ');
    });
  },
  known(app) {
    const o = app.optics, both = this.open(app);
    return 'KNOWN SCENES (they work; each part, between bars, is a line for "parts"):\n' + EXAMPLES.filter((e) => (this.KNOWN.includes(e.name) || (!e.optics && ['Swinging', 'Springs and dampers', 'Falling, rolling and sliding', 'Loads on beams'].includes(e.group))) && (both || !!e.optics === o)).map((e) => ({ e, L: this.linesOf(e.build().components) })).filter(({ L }) => L.length < 26).map(({ e, L }) => `${e.name} (${e.desc}): ${L.join(' | ')}`).join('\n');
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
    if (first && !S.components.some((c) => kindOf(c.type))) S.kind = kindOf(first.type);
    for (const p of parts) {
      const d = TYPES[p.type];
      if (kindOf(p.type) && kindOf(p.type) !== (S.kind || 'mechanics')) { problems.push(`${p.ref}: a ${p.type} belongs in ${kindOf(p.type) === 'optics' ? 'an optics' : 'a mechanics'} scene, and this is the other kind`); continue; }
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
