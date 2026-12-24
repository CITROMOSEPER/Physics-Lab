'use strict';
// The scene file format (.physlb: readable JSON), in the shape the gallery and cloud sync expect
// (WB.parse / WB.serialize, as in Whiteboard), and the built-in stickers.
//
//   { "v": 1 (2: optics), "kind": "optics" (else mechanics), "app": "physicslab", "title": "…", "board": {…}, "components": […], "pictures": […],
//     "settings": { "dt", "rate", "g", "gdir", "air" }, "scope": {…}, "images": { key: dataURL } }
//
// A component: { "id", "type", "x", "y", "q": [[dx, dy], …], "rot", "props": {…}, "name" } — js/parts.js.

(function () {
  const WB = (window.WB = window.WB || {});
  WB.FORMAT = 1;
  WB.FORMAT_OPTICS = 2;                          // (an optics scene: an app from before them says it is too new, instead of showing an empty board)
  WB.EXT = '.physlb';

  WB.parse = function (text) {
    let d;
    try { d = typeof text === 'string' ? JSON.parse(text) : text; } catch { throw new Error('That file isn’t a scene this app can read'); }
    if (!d || d.app === 'circuitlab' || !Array.isArray(d.components)) throw new Error('That file isn’t a scene this app can read');
    if (d.v > (d.kind === 'optics' ? WB.FORMAT_OPTICS : WB.FORMAT)) throw new Error('eNewer');
    if (typeof d.title !== 'string' || !d.title.trim()) d.title = 'Untitled';
    if (!Array.isArray(d.pictures)) d.pictures = [];
    return d;
  };
  WB.serialize = (d) => JSON.stringify({ ...d, v: d.kind === 'optics' ? WB.FORMAT_OPTICS : WB.FORMAT, app: 'physicslab' }, null, 1);

  /* Built-in stickers: common mechanisms, under their headings (js/examples.js makes them). */
  const item = (key, title, parts) => ({ key, label: title, make: () => WB.serialize({ title, components: parts() }) });
  const optic = (key, title, parts) => ({ key, label: title, make: () => WB.serialize({ title, kind: 'optics', components: parts() }) });
  WB.builtins = {
    inkFor: () => '',
    tree: () => (window.app?.optics ? [
      { key: 'bBeams', items: [optic('isolator', 'Optical isolator', MADE.isolator), optic('expander', 'Beam expander', MADE.expander), optic('michelson', 'Michelson interferometer', MADE.michelson)] },
      { key: 'bMeasure', items: [optic('polariscope', 'Polariscope', MADE.polariscope), optic('photometer', 'Spectrophotometer', MADE.photometer)] },
    ] : [
      { key: 'bLinkages', items: [item('crank', 'Crank and piston', MADE.piston), item('fourbar', 'Four-bar linkage', MADE.fourbar), item('yoke', 'Scotch yoke', MADE.yoke), item('leg', 'Walking leg', MADE.leg), item('straight', 'Straight-line linkage', MADE.straight)] },
      { key: 'bGears', items: [item('pair', 'Pair of gears', MADE.gearpair), item('planet', 'Planetary gears', MADE.planetary), item('belt', 'Belt drive', MADE.belt)] },
      { key: 'bSprings', items: [item('hang', 'Mass on a spring', MADE.hanging), item('pend', 'Pendulum', MADE.pendulum), item('atwood', 'Weights over a pulley', MADE.atwood)] },
      { key: 'bVehicles', items: [item('cart', 'Cart with a motor', MADE.cart), item('car', 'Car with suspension', MADE.car)] },
    ]),
  };
})();
