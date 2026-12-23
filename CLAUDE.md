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
- Parts join where their ends meet (`js/build.js` says how). What an older file does must not change.
- Things are built at the start (t = 0). A change of a value while it runs goes on from where it is; a change of shape
  goes back to the start (`shapeKey` in `js/app.js`: add a new value there when it changes the shape).

## Files

Scenes are `.physlb` files: readable JSON (see `js/files.js`). Whatever a file or a link holds is checked in `accept`
(`js/app.js`) before it is used.
