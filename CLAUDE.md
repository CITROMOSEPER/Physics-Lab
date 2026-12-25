# Physics Lab

## Version stamp (bump it with every release)

The version is shown at the bottom of the Settings window, in `index.html`:

```html
<p id="app-version">version: 2026.12.23.01.</p>
```

Keep the text exactly in that shape: `version: YYYY.MM.DD.NN.` (lowercase "version:", one space, trailing dot).
- `YYYY.MM.DD` is the date of the release.
- `NN` is that day's release count, two digits, starting at `01`.

Bump it every time changes are pushed to GitHub (each push to `main` is a release, since GitHub Pages deploys it): the same
date as today, add 1 to `NN`; an earlier date, today's date and `01`. In the same commit, raise the number in `sw.js`'s
`CACHE` (`physicslab-vN`) and run `python build.py`. A new script file also goes into `sw.js`'s `CORE` list. The line above
the version reads "Nemes Dániel © 2026-now", literally. Don't change it.

## One look with Whiteboard and Circuit Lab

Physics Lab is a sibling of the Whiteboard and Circuit Lab apps and must look and behave like them.
- `css/wb.css` is Whiteboard's own stylesheet, as Circuit Lab has it: refresh it from there instead of editing it. Physics
  Lab's own styles go in `css/style.css`, using the same tokens and squircle corners (`calc(Npx * var(--sq))`).
- `js/gallery.js`, `sync.js`, `p2p.js`, `qr.js`, `pdf.js`, `picker.js`, `io.js`, `live.js` and `lang.js` came from Circuit Lab
  with the word "circuit" changed to "scene" and few other changes. A bug found in one is probably in all three apps.
- New windows, menus and controls reuse the existing markup and classes.

## Languages

The interface is written in English; `js/lang.js` translates what the page shows, by the English text, using
`js/lang-data.js` (`keys`: the English texts; one array per language, in the same order). A new or changed interface string
gets its translations in all thirteen languages there. Texts with something in them are written with `{0}`, `{1}`…
Check a word taken from Circuit Lab before using it: there "Ground" is electrical and "Length" was a time.

## Mechanics

- `js/physics.js` is SI, y up, angles anticlockwise; the board is in grid steps of 10 cm, y down (`js/parts.js`, `M`).
  `js/build.js` is the only place that turns one into the other.
- After any change to `physics.js`, `build.js` or the bodies in `parts.js`, run `python tests/run.py`. A new kind of joint or
  force gets a check there against a formula.
- `js/grains.js` (water, sand, jelly) is approximate and slow by nature: `Grains.MOST` caps the particles to what keeps up with
  real time. A particle gives a body back exactly what it is pushed with, as a force over the next steps (`F`).
- `js/loads.js` is on its own: it reads the scene and `buildWorld`'s meetings, not the running mechanics. Its checks are
  `tests/loads.js`, statics-table cases. A new support or load part needs a case there and in `model()`.
- What is poured by hand while it runs is not in the scene: it lives in `world.grains` only, and goes along when the world is made
  anew (`Grains.move`).
- Example shapes must not look like extremist symbols (hooked or bent spokes in a circle, such as a black sun or a swastika).
- Text is Circuit Lab's (`textLayout`, `textBlock`): keep the two the same. Annotations can be moved while things run.
- Parts join where their ends meet (`js/build.js` says how). What an older file does must not change.
- Things are built at the start (t = 0). A change of a value while it runs goes on from where it is; a change of shape
  goes back to the start (`shapeKey` in `js/app.js`: add a new value there when it changes the shape).

## Kinds of scene

- `js/kinds.js` (`KINDS`) says what the app has to know about each kind: its parts' categories, examples, file version, speeds, settings. Nothing else should ask
  "is it optics?" for a thing that every kind has. Space, thermodynamics and fields are made with `labKind` and have a world that is a `LabWorld`.
- A part of a newer kind says `kind: 'space'` (…); its measures get `(el, world)`; `d.inspect(app, section, c)` adds rows of its own. `advance(T)` keeps to its time budget and
  says how far it came. A `free` kind goes on from where it is after any change: `copyState` has to take everything over that hasn't changed.
- In a file they are `"v": 3`. What an older file does must not change.
- After a change run `python tests/run.py space` (or `thermo`, `fields`) and `examples-space` (…): every formula there comes from a textbook or a well-known number.
  A new effect gets a check there. What each is worked out with, and its limits, is in `docs/space-heat-fields.md`: keep it in step.
- Space is SI inside, y up, seen from above the orbits; a spacecraft's burns are one text (`readPlan`), as in the file and for Nova.
- Rockets: a design is one text (`v2; KIND x y …`, described at the top of `js/rocket.js`; `Rocketry.read` only takes what it knows, within limits), as in the file, the workshop and for Nova.
  Older ones, a stack from the top down, are read too and must stay so. What isn't joined on a drawing is a craft of its own (`crafts`); a craft's parts, joints, tanks and stages change in
  flight only through `change` in `js/space.js`, which casts what comes off as another craft. `js/space.js` flies them, `js/flight.js` shows them (and spacecraft) from beside and passes on the controls, `js/flightdeck.js` has the instruments, `js/workshop.js` the workshop (all three are one class, `Flight`:
  a name used in one is taken in the others). After a change of an engine, a part or the guidance, every preset must still reach its orbit
  or land (`tests/space.js`), and “Launch, then to the Moon” its Moon: its plan's angle and speed depend on the rocket.
- The state of a space scene is `SpaceWorld.save`/`restore` (a file's `state`, text; `KEEP` lists what is kept of each): what comes from a file is checked there, nothing else is taken. A new
  value that a flight needs to go on goes into `KEEP`. `js/timeline.js` keeps the marks (`past`), the window for going back, and what a file gets. Links go without the state.
- With rockets on their way the scene is not reset by a new or changed rocket (`KINDS.space.follows`): one put on its pad later has `born` (s) and `side` (m).
- What lies on a planet's ground or hangs in its air (smoke, wrecks, pads) is kept as an angle on the planet that turns (`turnRate`), never as a place: the ground moves at 465 m/s.
- A scene with `frame`/`turn` set can be watched from outside (`outside`); every path is kept both ways (`trail`, `trail2`).
- Fields: `js/fieldsolve.js` knows no parts. A grid's lines go through the edges of what is drawn; check a change with the capacitances, inductances and forces of the tests.
- The capacitor or coil saved for Circuit Lab is a file of that app: when its `capacitor` or `inductor` change there, change `CIRCUIT` in `js/fields.js`.

## Optics

- A scene is of one kind (`scene.kind`), for good: `kindOf` (`js/kinds.js`) says which parts belong where, `accept` refuses the others. In a file
  it is `"kind": "optics"` with `"v": 2`, so older versions say it is too new; a mechanics scene stays version 1, without `kind`.
- `js/optics.js` knows no parts and no board: faces, rays, paths. mm, nm, mW, y up; the board is in steps of 10 mm (`MM`), y down. Angles of
  polarization are from level, anticlockwise, seen against the light.
- After any change to it, to `chem.js` or to a part's `build`, run `python tests/run.py optics` and `examples-optics`. A new effect gets a check against a formula there.
- The numbers' sources are in `docs/optics.md`: a new material or substance gets its line.
- `OpticsWorld` (`js/optview.js`) stands in for the mechanics' `World`: worked out roughly at once (`OPT_LOW`), finely when nothing has changed for a moment.
  What an instrument reads is kept until then (`onceFor`).
- The lab exercises follow the papers of a student lab. Those, and the reports, are the user's: nothing of them goes into the repository but the numbers.
- The examples' measurements are done already: `js/optrows.js`, written by `python tests/rows.py`. Run it after a change to the light or to an example with a table
  (`--check` only compares). A new example with a `table` gets its line of what comes of it in `RES` there.
- Previews are worked out with `OPT_THUMB` and kept in the browser (`previewKept`), by the version, the colors and what is in the scene.
- The keys of the optics parts are in `bindKeys` (`opt`).

## Nova

- `js/nova.js` (the panel and chats are Circuit Lab's, the rest is shared) is the same file in Physics Lab and Chemistry Lab: change both. What differs is in
  `js/novascene.js`. `js/ai.js` and `js/richtext.js` are Circuit Lab's.
- `NOVA_GUIDE` in `js/novascene.js` tells Nova how the app is used: when a button, menu item, shortcut or window changes, change it there too.
- What Nova wants to build is made on a copy of the scene (`novaTry`) and tried out (`NovaScene.tryOut`) before the board is touched. It gives the points; a new part is described to it by its `desc` and values in `js/parts.js` or `js/optparts.js`.
- After a change to any of it, or to the parts, run `python tests/nova.py`: no AI and no key are needed.
- The AI key stays in this browser (`localStorage`), never in scenes, files or links.

## Files

Scenes are `.physlb` files: readable JSON (see `js/files.js`). Whatever a file or a link holds is checked in `accept`
(`js/app.js`) before it is used.
