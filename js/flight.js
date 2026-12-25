'use strict';
// Rockets seen from beside them, (the workshop they are built in is js/workshop.js). The view draws what js/space.js has worked out, in its true size, from a landing leg to
// the whole planet; js/flightdeck.js has the instruments.

const WRENCH = new Path2D('M14.7 6.300a4 4 0 0 0-5.400 5L3.500 17.100a1.900 1.900 0 0 0 2.700 2.700l5.800-5.800a4 4 0 0 0 5-5.400l-2.600 2.600-2.300-.6-.6-2.300z');
class Flight {
  constructor(app) {
    this.app = app; this.on = false; this.id = null; this.z = 4; this.smoke = []; this.hud = document.getElementById('flight-hud'); this.keys = new Set(); this.shown = 0; this.angle = 0;
    this.buildHud(); this.buildShop(); this.watchDoor();
  }
  /** The rocket it is about, as it flies now. */
  get el() { const w = this.app.world; if (!this.id || this.app.scene.kind !== 'space' || !w?.one) return null; const e = w.one(this.id) || w.els.get(this.home); return e && (e.veh || e.c.type === 'craft') ? e : null; }
  /** The part of the drawing it comes from: a craft that has come off one (or stood beside it on its drawing) goes by the same name with a number. */
  get home() { return this.id?.split('/')[0]; }
  get part() { return this.app.scene.components.find((c) => c.id === this.home); }
  /** How long and wide it is, m: a spacecraft without stages is a probe of this size. */
  size(e) { return e.veh ? [Rocketry.length(e.veh), Rocketry.widest(e.veh)] : [7, 19]; }
  get mine() { const e = this.el; return !!e && e.p.pilot === 'hand' && !e.auto && (!e.veh || e.veh.ctrl); }
  /** What the view goes along with: the rocket, or a piece that has dropped off it. */
  get seen() { const e = this.el; if (!e) return null; const d = this.watch && this.app.world.shedding.find((o) => o.id === this.watch && !o.gone); return d && d.main ? d : e; }
  /** On to the next piece that still flies (or stands), and back to the rocket. */
  pieces() { const e = this.el, w = this.app.world; return e ? [...w.small.filter((o) => !o.gone && o.main && (o === e || (o.veh?.ctrl && !o.down))), ...w.shedding.filter((o) => !o.gone && !o.of?.shell && !o.of?.bit && !o.veh?.ctrl && o.main === e.main && (o.id === this.watch || (!(o.down && w.t - o.down.t > 60) && Math.hypot(o.X - e.X, o.Y - e.Y) < 3e6)))] : []; }
  other(step = 1) { const e = this.el; if (!e) return; const L = this.pieces(), i = L.indexOf(this.seen), n = L[(i + step + L.length) % L.length]; this.look(n.id); }
  look(id) { const o = this.app.world.one(id); if (o?.veh?.ctrl && !o.gone) { this.id = o.id; this.watch = null; this.stSame = null; } else this.watch = id === this.id ? null : id; this.wait = null; this.app.editor.dirty = true; this.update(true); }

  /** What can be looked at from beside it. */
  can(c) { return !!c && (c.type === 'rocket' || c.type === 'craft'); }
  open(id, { run = false, zoom = 0 } = {}) {
    const c = this.app.scene.components.find((o) => o.id === String(id).split('/')[0] && this.can(o)); if (!c) return;
    this.id = id; this.on = true; this.watch = null; this.wait = null; this.leave = 0; this.smoke = []; const e = this.el, L = e ? Math.max(8, this.size(e)[0]) : 40; const T = e?.target && this.app.world.one(e.target), far = T && T !== e && T.main === e.main ? Math.hypot(T.X - e.X, T.Y - e.Y) : 1e9; this.z = zoom || Math.min((this.app.editor.H * 0.34) / L, far < 400 ? (Math.min(this.app.editor.W - 340, this.app.editor.H) * 0.42) / (far + (T.veh?.R || 5)) : 1e9); this.want = this.z; this.app.editor.sel = new Set(); this.app.selectionChanged();
    const S = this.app.scene.settings; if (S.rate > 20 && e?.veh && (e.phase !== 'orbit' || this.mine)) { this.was = [S, S.rate]; S.rate = 10; this.app.updateSpeedTitle(); }       // (on the map it goes on as fast as before)
    if (run) this.app.setRunning(true); this.show();
  }
  close() { this.on = false; const S = this.app.scene.settings; if (this.was?.[0] === S && S.rate === 10) { S.rate = this.was[1]; this.app.updateSpeedTitle(); } this.was = null; this.show(); if (this.el && this.app.scene.settings.follow !== this.home) this.app.track(this.home, true); }
  /** How large (pixels to a metre) things are where the map takes over, and where the map hands back. */
  edge(P) { const H = this.app.editor.H, u = this.app.world.unit; return [Math.min((0.3 * H) / P.R, 130 / u), Math.min((0.95 * H) / P.R, 159 / u)]; }
  /** Out to the map, just as large. */
  toMap(steps = 0) {
    const ed = this.app.editor, u = this.app.world.unit, z = this.z; this.fade(); this.close(); const n = this.app.insets(), m = Math.min(ed.W - n.left - n.right, ed.H - n.top - n.bottom) / 2; ed.centre(this.id, steps || m / (z * u), false); this.app.viewChanged?.();
  }
  /** Zooming in on the map: at a rocket, that ends beside it. Says whether it did. */
  nearer(sx, sy, scale) {
    const app = this.app, w = app.world; if (this.on || app.scene.kind !== 'space' || !w?.small || app.sheetOpen()) return false; const ed = app.editor;
    const at = (e) => { const [x, y] = e.P[0]; return Math.hypot(x * ed.scale + ed.ox - sx, y * ed.scale + ed.oy - sy); }, L = w.small.filter((e) => (this.can(e.c) || e.veh?.ctrl) && e.main && !e.gone && (at(e) < 110 || app.scene.settings.follow === e.id)).sort((a, b) => at(a) - at(b)), e = L[0];
    if (!e || scale / w.unit < this.edge(e.main)[1]) return false;
    this.fade(); const watch = this.id === e.id ? this.watch : null; this.open(e.id, { zoom: scale / w.unit }); this.watch = watch; return true;
  }
  /** One picture turns into the other. */
  fade() { const cv = this.app.editor.cv, r = cv.getBoundingClientRect(), o = document.createElement('canvas'); if (!r.width || document.hidden) return; o.width = cv.width; o.height = cv.height; try { o.getContext('2d').drawImage(cv, 0, 0); } catch { return; } o.className = 'flight-fade'; Object.assign(o.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); cv.after(o); requestAnimationFrame(() => requestAnimationFrame(() => { o.style.opacity = 0; })); setTimeout(() => o.remove(), 450); }
  /** The scene has changed: is there still a rocket to look at? */
  check() { if (this.id && !this.app.scene.components.some((o) => o.id === this.home && this.can(o))) { this.id = null; this.on = false; } if (this.app.scene.kind !== 'space') { this.on = false; this.id = null; } this.show(); }

  /* ================= the view ================= */
  render(ctx, W, H) {
    const app = this.app, w = app.world, me = this.el; if (!me || !me.main) { this.on = false; this.show(); return; }
    if (this.wait) { const d = w.shedding.find((o) => o.from === me.id && o.auto); if (d) { this.watch = d.id; this.wait = null; } }                 // (an example that wants to show the stage that comes back)
    const e = this.seen;
    const P = e.main, q = w.sight(e), L = this.size(e)[0], ins = app.insets ? app.insets() : { left: 0, right: 0, top: 0, bottom: 0 }, shake = this.shaking(e, q), cx = ins.left + (W - ins.left - ins.right) / 2 + shake[0], cy = ins.top + (H - ins.top - Math.max(ins.bottom, this.hud.offsetHeight + 24)) / 2 + shake[1]; this.z *= Math.exp(Math.log(this.want / this.z) * 0.18); const z = this.z, [out] = this.edge(P);
    if (z < out * 1.02 && this.want < z) { this.toMap(); return; }
    if (this.leave && me.phase === 'orbit') { const n = this.leave; this.leave = 0; this.toMap(n); return; }          // (an example that goes on on the map)
    // up on the screen is away from the ground; the middle of the rocket is in the middle
    // (far out it turns until it lies as the map does)
    const ux = q.ux, uy = q.uy, near = clamp(Math.log(z / out) / Math.log(12), 0, 1), k0 = near * near * (3 - 2 * near), B = Math.PI / 2 + Math.atan2(-ux, uy) * k0, sux = Math.cos(B), suy = Math.sin(B), tx = suy, ty = -sux, mid = this.middle(e), mx = e.X + mid[0], my = e.Y + mid[1];
    const at = (X, Y) => { const dx = X - mx, dy = Y - my; return [cx + (dx * tx + dy * ty) * z, cy - (dx * sux + dy * suy) * z]; }; this.view = { mx, my, cx, cy, tx, ty, sux, suy, z };
    this.door = null; this.sky(ctx, W, H, q, P, at); const spin = w.turnRate(P) * w.t;
    // the ground, as far as it can be seen
    const R = P.R, a0 = Math.atan2(uy, ux), wide = Math.min(Math.PI, ((W + H) / z / R) * 0.9 + 0.02 * Math.sqrt(Math.max(0, q.h) / R) * 20 + 1e-7), N = 160, pts = []; for (let i = 0; i <= N; i++) { const s = (i / N) * 2 - 1, a = a0 - Math.sign(s) * Math.abs(s) ** 1.7 * wide; pts.push(at(P.X + R * Math.cos(a), P.Y + R * Math.sin(a))); }
    if (R * z < 6 * H) { const [x, y] = at(P.X, P.Y); ctx.beginPath(); ctx.arc(x, y, R * z, 0, 7); }
    else { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(clamp(p[0], -1e5, 1e5), clamp(p[1], -1e5, 1e5)) : ctx.moveTo(clamp(p[0], -1e5, 1e5), clamp(p[1], -1e5, 1e5)))); if (wide < Math.PI) { ctx.lineTo(1e5, H + 1e5); ctx.lineTo(-1e5, H + 1e5); } ctx.closePath(); }
    const [top, deep] = this.soil(P); const g0 = pts[N / 2 | 0]?.[1] ?? H, q2 = ctx.createLinearGradient(0, g0, 0, g0 + Math.max(60, Math.min(H, 4e3 * z))); q2.addColorStop(0, top); q2.addColorStop(1, deep); ctx.fillStyle = q2; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; ctx.stroke();
    if (k0 < 1) for (const b of w.big) {                                     // (and the bodies look as they do there)
      if (b.gone) continue; const [x, y] = at(b.X, b.Y), a = b === P ? 1 - k0 : 1; if (a < 0.02 || Math.abs(x) > 1e5 || Math.abs(y) > 1e5) continue; const S = z * w.unit; ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.rotate(B - Math.PI / 2); ctx.scale(S, S); TYPES[b.c.type].draw({ ctx, lw: 1.5 / S, on: '#0a84ff', fg: '#fff', bare: b === P }, b.c, [[0, 0]], b); ctx.restore();
    }
    this.scenery(ctx, W, H, P, a0, spin, at, z, q);
    for (const o of w.small) if (o.c.type === 'rocket' && o.site?.on === P && (o.id === this.home || (o.phase === 'pad' && !o.landed && !o.gone))) this.launchPad(ctx, o, P, spin, at, z, o.id === this.home);
    this.smokes(ctx, w, P, spin, at, z, q);
    { const T = me.target && w.one(me.target); if (T && T !== e && T.main === P && !T.gone) this.path(ctx, w, T, at, '#30d158'); } if (L * z < 60) this.path(ctx, w, e, at);
    // the other rockets and the pieces that have dropped off
    const all = [...w.small.filter((o) => o !== e && !o.gone), e];
    for (const o of all) {
      if (o.docked) continue; if (o.boom) { this.crashed(ctx, o, w, at, z, P, a0); continue; } const v = o.veh, [x, y] = at(o.X, o.Y), l = this.size(o)[0], big = l * z, c = this.can(o.c) || o.veh?.ctrl ? this.called(o) : '', T = me.target && w.one(me.target) === o; if (x < -400 - big || x > W + 400 + big || y < -400 - big || y > H + 400 + big) { if (o !== e && (T || o.veh?.ctrl || o.from === e.id || o.id === e.from || (o.from && o.from === e.from)) && !o.of?.shell && !o.of?.bit) this.pointer(ctx, W, H, x, y, o, e); continue; }
      const col = TINTS[o.p.color] || '#ff9500'; let tilt = o.th ?? this.heading(o); if (o === e && v || v) { o.shown = o.shown === undefined ? o.th : o.shown + Math.atan2(Math.sin(o.th - o.shown), Math.cos(o.th - o.shown)) * (app.running && app.scene.settings.rate <= 20 ? 0.25 : 1); tilt = o.shown; }
      const sx = Math.cos(tilt) * tx + Math.sin(tilt) * ty, sy = Math.cos(tilt) * sux + Math.sin(tilt) * suy, rot = Math.atan2(sx, sy); ctx.save();
      if (big < 14 || (!v && o.c.type !== 'craft')) { ctx.translate(x, y); ctx.rotate(rot); ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(4.5, 6); ctx.lineTo(-4.5, 6); ctx.closePath(); ctx.fillStyle = o === e ? '#ffffff' : col; ctx.fill(); ctx.strokeStyle = '#0a84ff'; ctx.lineWidth = o === e ? 2 : 0; if (o === e) ctx.stroke(); if (v?.thr > 0 && o.F) { ctx.beginPath(); ctx.moveTo(-3, 7); ctx.lineTo(0, 16); ctx.lineTo(3, 7); ctx.fillStyle = '#ff9f0a'; ctx.fill(); } ctx.restore(); if (c && o !== e) this.label(ctx, T ? `◇ ${c}` : c, x, y - 16); continue; }
      ctx.translate(x, y); ctx.rotate(rot); ctx.scale(z, -z);
      if (!v) { const q4 = w.sight(o); if (q4.rho > 1e-9 && q4.gv > 900) { const u = { cx: 0, cy: l / 2, box: [-1.2, 1.2, 1.2, 5.2], parts: [{ k: 'sat', hull: [[-1.2, 1.2], [1.2, 1.2], [1.2, 5.2], [-1.2, 5.2]] }] }; ctx.save(); ctx.translate(0, -l / 2); this.effects(ctx, { see: q4, flux: 1.74e-4 * Math.sqrt(q4.rho) * q4.gv ** 3, phase: 'fly' }, u, z, tilt, true); ctx.restore(); } }
      if (!v) this.probe(ctx, col, 1 / z, !!o.burn || (o.flash !== undefined && w.t > 0 && w.t - o.flash < (app.scene.settings.rate || 1) * 0.35), -l / 2);
      else {
        const s = o.see, back = s && s.gv > 1 ? Math.atan2(-s.gy, -s.gx) - tilt : 0; ctx.translate(-v.cx, -v.cy); this.effects(ctx, o, v, z, tilt, true);
        Rocketry.draw(ctx, v, { px: 1 / z, color: col, pr: s?.pr ?? q.pr, live: true, up: back, jets: this.blows(o), sel: o === me && this.tapped !== undefined && v.by.has(this.tapped) ? new Set([this.tapped]) : null });
      }
      if (v) this.effects(ctx, o, v, z, tilt);
      ctx.restore(); if (c && o !== e) this.label(ctx, T ? `◇ ${c}` : c, x, y - big / 2 - 14);
    }
    { const p = me.veh && this.on && !me.down ? me.veh.by.get(this.tapped) : null; if (p && this.mine && Rocketry.ACTS[p.k]) { const H = (p.hull || Rocketry.outline(p)).map(([x, y]) => { const [a, b] = w.arm(me, x, y); return at(me.X + a, me.Y + b); }), s = this.does(p); this.hint = s; this.label(ctx, WB.l10n ? WB.l10n.t(s) : s, H.reduce((t, q) => t + q[0], 0) / H.length, Math.min(...H.map((q) => q[1])) - 14); } else this.hint = ''; }
    this.lines(ctx, w, me, at, z); this.blasts(ctx, w, P, at, z);
    // where something has let go: puffs of smoke at the separators themselves
    for (const o of w.small) { const p = o.puffs, s = p ? (performance.now() - p.at) / 800 : 1; if (!p || s >= 1 || !o.veh || o.gone) { if (p) o.puffs = null; continue; } for (const [x, y, wide] of p.L) { const [a, b] = w.arm(o, x, y), [sx, sy] = at(o.X + a, o.Y + b), k = Math.max(wide * z, 5); for (let i = 0; i < 10; i++) { const t = i * 0.628 + 0.3, r = k * (0.35 + 0.8 * s); ctx.beginPath(); ctx.arc(sx + Math.cos(t) * r, sy + Math.sin(t) * r * 0.7, k * (0.14 + 0.24 * s), 0, 7); ctx.fillStyle = `rgba(230,232,238,${0.5 * (1 - s)})`; ctx.fill(); } } app.editor.dirty = true; }
    // how large things are
    const bar = niceLen(110 / z), bx = ins.left + 18, by = ins.top + 14; ctx.fillStyle = ctx.strokeStyle = KINDS.space.airK(P, Math.max(0, q.h)) > 0.62 ? 'rgba(0,0,0,0.65)' : 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by + 6); ctx.lineTo(bx + bar * z, by + 6); ctx.lineTo(bx + bar * z, by); ctx.stroke(); ctx.font = `600 12px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(bar >= 1000 ? `${bar / 1000} km` : `${bar} m`, bx, by + 11);
    if (app.running || Math.abs(this.want - z) > z * 0.01) app.editor.dirty = true;
  }
  /** Where one was lost: a flash, and what is left of it, on the ground that turns along with the planet. */
  crashed(ctx, o, w, at, z) {
    const b = o.boom, B = b.on.into || b.on, a = b.a + w.turnRate(b.on) * (w.t - b.t), s = (performance.now() - b.at) / 1000, [x, y] = at(B.X + b.r * Math.cos(a), B.Y + b.r * Math.sin(a)); if (Math.abs(x) > 5000 || Math.abs(y) > 5000) return;
    const c = Math.cos(a), n = Math.sin(a), g = (b.on.mu / b.on.R ** 2) || 9.8;
    if (b.how !== 'burn') for (let i = 0; i < 11; i++) {
      const r1 = Math.abs(Math.sin(i * 91.7 + b.a * 7) * 4375.5) % 1, r2 = Math.abs(Math.sin(i * 37.3 + 2) * 9631.1) % 1, size = b.d * (0.22 + 0.4 * r2), up = Math.sqrt(2 * g * (1 + r1 * b.l * 0.45)), fall = (2 * up) / g, t = Math.min(s, fall), along = (r2 - 0.5) * Math.min(3, b.l / 6 + 1) * b.d * 1.6 * (t / fall) * 2, h = Math.max(0, up * t - (g * t * t) / 2) + size * 0.2;
      if (size * z < 1.2) continue; const [px, py] = at(B.X + (b.r + h) * c + along * n, B.Y + (b.r + h) * n - along * c); ctx.save(); ctx.translate(px, py); ctx.rotate(r1 * 6 + (s < fall ? t * 5 * (r2 - 0.5) : fall * 5 * (r2 - 0.5))); ctx.fillStyle = ['#c9ccd2', '#7b7f86', '#3a3d42'][i % 3]; ctx.strokeStyle = '#4b4e54'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-size * z * 0.5, -size * z * 0.25); ctx.lineTo(size * z * 0.45, -size * z * (0.1 + 0.3 * r1)); ctx.lineTo(size * z * 0.5, size * z * 0.25); ctx.lineTo(-size * z * 0.35, size * z * 0.3); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore(); if (s < fall) this.app.editor.dirty = true;
    }
    if (s < 1.6) { this.blast(ctx, x, y, Math.max(26, b.d * 5 * z) * 1.5, s / 1.6, b.a); this.app.editor.dirty = true; }
  }
  /** A blast: a fireball that swells and turns to smoke, and sparks. s: 0 … 1, how far it has got; seed: so that each is another. */
  blast(ctx, x, y, r, s, seed = 0) {
    const h = (n) => Math.abs(Math.sin(n * 91.7 + seed * 1234.5) * 43758.5453) % 1, grow = 1 - (1 - s) ** 3, hot = clamp(1 - s * 1.5, 0, 1), puff = (px, py, R, c, a) => { const g = ctx.createRadialGradient(px, py, 0, px, py, R); g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(0.55, `rgba(${c},${a * 0.75})`); g.addColorStop(1, `rgba(${c},0)`); ctx.beginPath(); ctx.arc(px, py, R, 0, 7); ctx.fillStyle = g; ctx.fill(); }; ctx.save();
    for (let i = 0; i < 9; i++) { const a = i * 0.698 + h(i), R = r * (0.15 + 0.75 * grow) * (0.6 + 0.4 * h(i + 20)); puff(x + Math.cos(a) * R, y + Math.sin(a) * R, r * (0.3 + 0.35 * grow), '70,66,64', 0.55 * (1 - s)); }
    ctx.globalCompositeOperation = 'lighter'; if (hot > 0) { for (let i = 0; i < 7; i++) { const a = i * 0.898 + h(i + 5) * 2, R = r * 0.55 * grow * h(i + 9); puff(x + Math.cos(a) * R, y + Math.sin(a) * R, r * (0.3 + 0.35 * grow), '255,110,30', 0.6 * hot); } puff(x, y, r * (0.25 + 0.45 * grow), '255,215,130', 0.9 * hot); if (s < 0.25) puff(x, y, r * 1.6, '255,255,240', 0.8 * (1 - s * 4)); }
    ctx.lineCap = 'round'; for (let i = 0; i < 14; i++) { const a = i * 0.449 + h(i + 40), far = r * (0.4 + 1.5 * h(i + 60)) * grow, l = r * 0.22 * (1 - s); ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * far, y + Math.sin(a) * far); ctx.lineTo(x + Math.cos(a) * (far + l), y + Math.sin(a) * (far + l)); ctx.strokeStyle = `rgba(255,${170 + Math.round(60 * h(i))},90,${(1 - s) ** 1.5})`; ctx.lineWidth = Math.max(1, r * 0.018); ctx.stroke(); } ctx.restore();
  }
  label(ctx, t, x, y) { ctx.font = `600 12px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 3; ctx.strokeText(t, x, y); ctx.fillText(t, x, y); }
  /** At the edge: where a stage that is out of sight flies, and how far away it is. */
  pointer(ctx, W, H, x, y, o, e, T = this.el?.target && this.app.world.one(this.el.target) === o) { if (o.down || o.landed) return; const d = Math.hypot(o.X - e.X, o.Y - e.Y); if (d > (T ? 1e9 : 3e6) || this.z < 0.01) return; const px = clamp(x, 60, W - 60), py = clamp(y, 90, H - 180), a = Math.atan2(y - py, x - px); ctx.save(); ctx.translate(px, py); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-5, 6); ctx.lineTo(-5, -6); ctx.closePath(); ctx.fillStyle = T ? '#30d158' : TINTS[o.p.color] || '#ff9500'; ctx.fill(); ctx.restore(); this.label(ctx, (T ? '◇ ' : '') + fmtQ(d >= 1e3 ? d / 1e3 : d, d >= 1e3 ? 'km' : 'm', 2), px, py + 16); }
  /** Space, stars, and over them the air: each height has its colour, however far one has zoomed. */
  sky(ctx, W, H, q, P, at) {
    const K = KINDS.space, which = P.p.which; ctx.fillStyle = '#070a14'; ctx.fillRect(0, 0, W, H); const V = this.view, here = Math.hypot(V.mx - P.X, V.my - P.Y) - P.R, dim = K.airK(P, here);
    if (dim < 0.8) { ctx.fillStyle = '#ffffff'; const turn = Math.atan2(q.uy, q.ux) * 420; for (let i = 0; i < 620; i++) { const h = (n) => Math.abs(Math.sin(i * 127.1 + n * 311.7) * 43758.5453) % 1, x = (((h(1) * 2600 + turn * (0.6 + (i % 5) * 0.1)) % 2600) + 2600) % 2600, y = h(2) * 1700, b = h(3) ** 3; if (x > W || y > H) continue; ctx.globalAlpha = (0.3 + 0.7 * b) * (1 - dim); ctx.beginPath(); ctx.arc(x, y, 0.5 + 0.9 * b, 0, 7); ctx.fill(); } ctx.globalAlpha = 1; }
    if (!P.rho) return; const top = K.airTop(P), z = V.z, [x, y] = at(P.X, P.Y), N = 16;
    if (P.R * z < 2e5) { const r0 = P.R * z, r1 = (P.R + top) * z, h = ctx.createRadialGradient(x, y, r0, x, y, r1); for (let i = 0; i <= N; i++) h.addColorStop((i / N) ** 1.4, K.airAt(P, which, (i / N) ** 1.4 * top)); ctx.beginPath(); ctx.arc(x, y, r1, 0, 7); ctx.fillStyle = h; ctx.fill(); ctx.beginPath(); ctx.arc(x, y, r1, 0, 7); }
    else { const alt = (sy) => here + (V.cy - sy) / z, hi = alt(0), lo = alt(H), g = ctx.createLinearGradient(0, 0, 0, H); for (let i = 0; i <= N; i++) g.addColorStop(i / N, K.airAt(P, which, Math.max(0, hi + ((lo - hi) * i) / N))); ctx.fillStyle = g; const y1 = V.cy - (top - here) * z; ctx.fillRect(0, Math.max(0, y1), W, H); ctx.beginPath(); if (y1 > -5 && y1 < H + 5) { ctx.moveTo(0, y1); ctx.lineTo(W, y1); } }
    ctx.strokeStyle = K.AIRS[which] || '#8fc0ea'; ctx.globalAlpha = 0.45; ctx.lineWidth = 1; ctx.stroke(); ctx.globalAlpha = 1;
  }
  soil(P) { return { earth: ['#6fa757', '#4a6b3a'], moon: ['#a9a69f', '#6f6c66'], mars: ['#c26a41', '#7d3f26'], mercury: ['#9c9691', '#5f5a55'], venus: ['#c9a25f', '#7f6237'], io: ['#dccb5a', '#9a8a2c'], titan: ['#b58a3d', '#6d5120'], europa: ['#d9d2c4', '#a39a89'] }[P.p.which] || [P.color === '#111114' ? '#222' : P.color, mix(P.color, '#000000', 0.45)]; }
  /** Bushes, rocks and clouds: fixed to the ground, so that one sees how fast it goes by. */
  scenery(ctx, W, H, P, a0, spin, at, z, q) {
    if (q.h * z > 4 * H + 9000 * z) return;
    const green = P.p.which === 'earth', each = (gap, seen, fn) => { if (gap * z < seen) return; const n = Math.ceil(W / z / gap / 2) + 2, k0 = Math.round(((a0 - spin) * P.R) / gap); if (n > 90) return; for (let i = -n; i <= n; i++) { const k = k0 + i, r = Math.abs(Math.sin(k * 127.1 + 3.7) * 43758.5453) % 1; fn(k, r, (s, h) => { const a = ((k + s) * gap) / P.R + spin; return at(P.X + (P.R + h) * Math.cos(a), P.Y + (P.R + h) * Math.sin(a)); }); } };
    if (P.rho > 0.5) each(2600, 40, (k, r, pos) => { const [x, y] = pos(r, 2200 + r * 5200), s = (500 + r * 700) * z; ctx.fillStyle = 'rgba(255,255,255,0.5)'; for (const [a, b, c] of [[0, 0, 1], [-0.7, 0.12, 0.6], [0.75, 0.1, 0.65]]) { ctx.beginPath(); ctx.ellipse(x + a * s, y + b * s, c * s, c * s * 0.32, 0, 0, 7); ctx.fill(); } });
    each(23, 9, (k, r, pos) => { if (r < 0.35) return; const [x, y] = pos(r, 0), s = (green ? 0.8 + r * 2.2 : 0.4 + r * 1.6) * z; ctx.beginPath(); if (green && r > 0.75) { ctx.fillStyle = '#5b4632'; ctx.fillRect(x - s * 0.09, y - s * 1.2, s * 0.18, s * 1.2); ctx.fillStyle = '#3f7a3c'; ctx.moveTo(x - s * 0.7, y - s * 0.7); ctx.lineTo(x, y - s * 3); ctx.lineTo(x + s * 0.7, y - s * 0.7); } else { ctx.fillStyle = green ? '#548a43' : 'rgba(0,0,0,0.2)'; ctx.ellipse(x, y, s, s * 0.6, 0, Math.PI, 0); } ctx.fill(); });
    each(900, 24, (k, r, pos) => { const [x, y] = pos(r, 0), s = (60 + r * 120) * z; ctx.beginPath(); ctx.ellipse(x, y + 1, s * 1.8, s * (green ? 0.35 : 0.22), 0, Math.PI, 0); ctx.fillStyle = green ? 'rgba(74,120,62,0.55)' : 'rgba(0,0,0,0.14)'; ctx.fill(); });
    void q; void H;
  }
  launchPad(ctx, e, P, spin, at, z, near) {
    if (e.p.start === 'ground' && near) this.base(ctx, e, P, spin, at, z); if (z < 0.25) return; const a = e.site.a + spin, [x, y] = at(P.X + P.R * Math.cos(a), P.Y + P.R * Math.sin(a)); if (x < -900 || x > innerWidth + 900) return; const { l, left, right, n: many } = this.drawn(e); if (e.p.start !== 'ground') return;
    ctx.fillStyle = '#8b8d92'; ctx.fillRect(x + (left - 9) * z, y - 0.2 * z, (right - left + 18) * z, 1.6 * z); if (l < 9) return; const X = x + (right + 3) * z, h = l * 0.92 * z, b = 3.2 * z; ctx.strokeStyle = '#b8443a'; ctx.lineWidth = Math.max(1, 0.22 * z); ctx.beginPath(); ctx.moveTo(X, y); ctx.lineTo(X, y - h); ctx.moveTo(X + b, y); ctx.lineTo(X + b, y - h); const n = Math.max(3, Math.round(h / b)); for (let i = 0; i < n; i++) { const y1 = y - (h * i) / n, y2 = y - (h * (i + 1)) / n; ctx.moveTo(X, y1); ctx.lineTo(X + b, y2); ctx.moveTo(X, y2); ctx.lineTo(X + b, y2); } if (e.phase === 'pad' && !e.landed) for (const k of [0.55, 0.86]) { ctx.moveTo(X, y - h * k); ctx.lineTo(x + (many > 1 ? right - 1 : Math.max(1, right * 0.6)) * z, y - h * k); } ctx.stroke();
  }
  smokes(ctx, w, P, spin, at, z, q) {
    const S = this.smoke, now_ = performance.now(), run = this.app.running && this.app.rateNow() <= 20;
    if (run) for (const o of w.small) {
      if (!o.veh || o.main !== P || !(o.F > 0) || !o.see || !(o.see.rho > 0.003) || o.down) { o.puff = null; continue; }
      const E = Rocketry.lit(o.veh); if (!E.length) { o.puff = null; continue; } const lo = Math.min(...E.map((p) => p.x - p.w / 2)), hi = Math.max(...E.map((p) => p.x + p.w / 2)), d = clamp((hi - lo) * 0.8, 1, 12), [ex, ey] = w.arm(o, (lo + hi) / 2, Math.min(...E.map((p) => p.y - p.h / 2)) - 2.2 * d), X = o.X + ex - P.X, Y = o.Y + ey - P.Y, r = Math.hypot(X, Y), a = Math.atan2(Y, X) - spin, l = o.puff; o.puff = { r, a, at: now_ }; if (z * d < 1.5) continue;
      const da = l ? Math.atan2(Math.sin(a - l.a), Math.cos(a - l.a)) : 0, far = l ? Math.hypot(r - l.r, da * r) : 0; if (!l || far > 5000 || now_ - l.at > 400) continue;
      const gap = Math.max(d * 0.55, far / 18), n = Math.max(1, Math.min(18, Math.round(far / gap))); if (far < d * 0.2 && Math.random() > 0.35) continue;
      for (let i = 1; i <= n; i++) { const f = i / n; S.push({ r: l.r + (r - l.r) * f + (Math.random() - 0.5) * d * 0.4, a: l.a + da * f + ((Math.random() - 0.5) * d * 0.5) / r, at: l.at + (now_ - l.at) * f, d: Math.max(d, gap * 0.8), k: Math.min(1, o.see.pr * 2 + 0.15) * Math.min(1, (d * 1.6) / gap) }); }
    }
    while (S.length && (now_ - S[0].at > 7000 || S.length > 900)) S.shift();
    for (const s of S) { const t = (now_ - s.at) / 1000, r = s.d * (0.45 + 1.5 * Math.min(t, 1) + 0.6 * t), a = s.a + spin, R = Math.max(P.R + r * 0.3, s.r), [x, y] = at(P.X + R * Math.cos(a), P.Y + R * Math.sin(a)); ctx.beginPath(); ctx.arc(x, y, r * z, 0, 7); ctx.fillStyle = `rgba(236,236,240,${0.24 * s.k * Math.max(0, 1 - t / 7)})`; ctx.fill(); } if (S.length) this.app.editor.dirty = true; void q;
  }
  /** Where there is nothing to see between the craft and the bodies far away, a turn of the wheel goes much further. */
  zoom(f) {
    const s = this.seen, P = s?.main; f **= 1.5; if (s && P) { const h = Math.hypot(s.X - P.X, s.Y - P.Y) - P.R, H = this.app.editor.H, z = this.want, far = Math.min(Math.log10(3 / (this.size(s)[0] * z)), Math.log10((h * z) / (1.5 * H))); if (far > 0) f **= 1 + Math.min(3, 2 * far); } this.want = clamp(this.want * f, P ? this.edge(P)[0] * 0.8 : 1e-6, 60); this.app.editor.dirty = true;
  }

  /* ================= steering (the instruments: js/flightdeck.js) ================= */
  called(o) { if (o.c.name) return o.c.name; const n = o.id.split('/')[1] || ''; if (!o.veh) return ''; if (o.veh.ctrl) return `Rocket ${n}`; const has = (k) => o.veh.parts.some((p) => p.k === k); return has('srb') ? `Solid booster ${n}` : has('engine') ? `Stage ${n}` : `Piece ${n}`; }
  /** The steering jets by hand: ahead, back, left, right. */
  nudge_(keys) { const e = this.el; if (!e?.veh) return; const K = { KeyI: [1, 0], KeyK: [-1, 0], KeyJ: [0, 1], KeyL: [0, -1] }, L = keys.map((k) => K[k]).filter(Boolean), a = L.reduce((s, x) => s + x[0], 0), b = L.reduce((s, x) => s + x[1], 0); e.push = a || b ? [a, b] : null; if (e.push && !e.veh.parts.some((p) => p.k === 'rcs')) this.app.toast('It has no steering jets', null, null, 2500); if (e.push && !this.app.running) this.app.setRunning(true); this.app.world.ahead = null; this.app.editor.dirty = true; }
  gas(t) { const e = this.el; if (!e?.veh || !this.mine) return; e.veh.thr = clamp(t, 0, 1); this.app.world.ahead = null; this.app.editor.dirty = true; }
  /** The engines are felt: a light trembling, most of it low in the air and just as they light. */
  shaking(e, q) {
    if (!e.veh || !(e.F > 0) || !this.app.running || reducedMotion.value || this.app.rateNow() > 20) { this.lit = 0; return [0, 0]; } const t = performance.now(); this.lit ||= t; const a = Math.min(4, (0.5 + 1.6 * Math.sqrt(q.pr) + 2.5 * Math.exp((this.lit - t) / 500)) * Math.min(1, this.z / 2) * (0.5 + 0.5 * (e.veh.thr || 0))); return [a * Math.sin(t / 17) * Math.sin(t / 97), a * Math.sin(t / 13 + 1) * Math.cos(t / 83)];
  }
  /** Which way its steering jets blow, for drawing: [x, y, turn, middle] in the drawing's axes. */
  blows(o) {
    if (!o.veh || !this.app.running || o.phase === 'pad' || o.down) return null; const s = o.shove, c = Math.sin(o.th), k = -Math.cos(o.th), m = s ? Math.hypot(s[0], s[1]) || 1 : 1, turn = (o.see?.pr ?? 0) < 0.05 && (o.turnTo || Math.abs(o.w) > 0.01) ? o.turnTo || (Math.sin(performance.now() / 90) > 0.4 ? -Math.sign(o.w) : 0) : 0; if (!s && !turn) return null;
    return [s ? (s[0] * c + s[1] * k) / m : 0, s ? (-s[0] * k + s[1] * c) / m : 0, turn, o.veh.cx];
  }
  /** Drawn on the rocket, in metres and in its drawing's axes: what is hot or burnt, the cloud as it reaches the speed of sound, and the flames of the air in front of it. */
  effects(ctx, o, v, z, tilt, behind) {
    const s = o.see, t = performance.now(); if (!behind) for (const p of v.parts) { const H = p.hull || Rocketry.outline(p); if (p.hot > 0.2) p.burnt = Math.max(p.burnt || 0, Math.min(1, p.hot * 0.7)); if (p.burnt > 0.05) { Rocketry.trace(ctx, H); ctx.fillStyle = `rgba(28,20,16,${0.6 * p.burnt})`; ctx.fill(); } if (p.hot > 0.25) { Rocketry.trace(ctx, H); ctx.fillStyle = `rgba(255,${Math.round(90 + 110 * clamp(p.hot - 0.6, 0, 1))},30,${clamp(p.hot * 0.75, 0, 0.85)})`; ctx.fill(); } }
    if (!s || o.phase === 'pad' || o.down || !(s.gv > 60) || !(s.rho > 0)) return; if (!behind) this.cloud(ctx, v, s, tilt, z); const fire = this.app.world.cheats.heat || s.gv < 900 ? 0 : clamp(1.15 * ((o.flux || 0) / 1.1e6) ** 0.42 - 0.15, 0, 1); if (fire < 0.06) return;
    // (in axes where it flies upwards: how far forward it reaches, from its one side to the other)
    const a = Math.atan2(s.gy, s.gx) - tilt, c = Math.cos(a), k = Math.sin(a); let l = 1e9, r = -1e9; const E = []; for (const p of v.parts) { if (p.in) continue; const Q = (p.hull || Rocketry.outline(p)).map(([x, y]) => { const dx = x - v.cx, dy = y - v.cy; return [dx * c + dy * k, -dx * k + dy * c]; }); Q.forEach((q, i) => { E.push([q, Q[(i + 1) % Q.length]]); l = Math.min(l, q[0]); r = Math.max(r, q[0]); }); }
    const d = r - l; if (!(d > 0.05)) return; const N = 32, cap = []; for (let i = 0; i <= N; i++) { const x = clamp(l + (d * i) / N, l + d * 1e-4, r - d * 1e-4); let y = -1e9; for (const [[x1, y1], [x2, y2]] of E) if ((x1 - x) * (x2 - x) <= 0 && x1 !== x2) y = Math.max(y, y1 + ((x - x1) / (x2 - x1)) * (y2 - y1)); if (y > -1e8) cap.push([x, y]); } if (cap.length < 3) return;
    const top = Math.max(...cap.map((q) => q[1])), size = Math.min(d, 14), first = cap[0], last = cap[cap.length - 1];
    /* A sheet of air that lies on its front and streams away behind it: out: how far off it lies, back: how far it goes, flare: how it widens. */
    const sheet = (out, back, flare, fill) => { ctx.beginPath(); ctx.moveTo(l - out - back * flare, first[1] - back); ctx.quadraticCurveTo(l - out * 1.15, first[1] - back * 0.4, first[0] - out, first[1]); for (const [x, y] of cap) { const u = (2 * x - l - r) / d; ctx.lineTo(x + u * out * 0.6, y + out * (0.35 + 1.5 * (1 - u * u))); } ctx.lineTo(last[0] + out, last[1]); ctx.quadraticCurveTo(r + out * 1.15, last[1] - back * 0.4, r + out + back * flare, last[1] - back); for (let i = cap.length - 1; i >= 0; i--) ctx.lineTo(cap[i][0], Math.min(cap[i][1], top) - back * (0.8 + 0.2 * Math.abs((2 * i) / (cap.length - 1) - 1))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); };
    const fade = (y0, y1, L) => { const g = ctx.createLinearGradient(0, y0, 0, y1); for (const [f, q] of L) g.addColorStop(f, q); return g; }; ctx.save(); ctx.translate(v.cx, v.cy); ctx.rotate(a); const low = Math.min(...cap.map((q) => q[1]));
    if (fire >= 0.06) {
      if (!behind) { /* (over it, only a glow where the air meets it) */ const deep = size * 0.35; sheet(size * 0.05, deep, 0, fade(top + size * 0.12, top - deep, [[0, 'rgba(255,200,120,0)'], [0.3, `rgba(255,170,80,${0.5 * fire})`], [1, 'rgba(255,110,40,0)']])); ctx.restore(); return; }
      const wild = (i) => 0.75 + 0.25 * Math.sin(t / (37 + (i % 5) * 9) + i * 2.4), b = size * (1.4 + 4.6 * fire); ctx.globalCompositeOperation = 'lighter';
      sheet(size * 0.16, b, 0.06, fade(top + size * 0.15, low - b * 0.78, [[0, 'rgba(255,190,120,0)'], [0.05, `rgba(255,170,95,${0.75 * fire})`], [0.3, `rgba(255,105,35,${0.6 * fire})`], [1, 'rgba(200,30,10,0)']])); sheet(size * 0.07, b * 0.5 * wild(1), 0, fade(top + size * 0.08, low - b * 0.39, [[0, 'rgba(255,240,205,0)'], [0.08, `rgba(255,236,195,${0.85 * fire})`], [0.35, `rgba(255,190,90,${0.45 * fire})`], [1, 'rgba(255,90,20,0)']]));
      /* tongues of flame, and sparks that fly off */
      const n = Math.round(6 + 10 * fire); for (let i = 0; i < n; i++) { const f = (i + 0.5) / n, side = Math.abs(2 * f - 1), q = cap[Math.min(cap.length - 1, Math.round(f * (cap.length - 1)))], len = b * (0.45 + 0.65 * side) * wild(i), wide = size * 0.07 * (1 + fire), sway = size * 0.12 * Math.sin(t / 61 + i * 1.7); ctx.beginPath(); ctx.moveTo(q[0] - wide, q[1]); ctx.quadraticCurveTo(q[0] - wide * 0.6 + sway * 0.4, q[1] - len * 0.6, q[0] + sway + (f - 0.5) * size * 0.3, q[1] - len); ctx.quadraticCurveTo(q[0] + wide * 0.6 + sway * 0.4, q[1] - len * 0.6, q[0] + wide, q[1]); ctx.closePath(); ctx.fillStyle = fade(q[1], q[1] - len, [[0, `rgba(255,215,140,${0.5 * fire})`], [0.5, `rgba(255,120,30,${0.35 * fire})`], [1, 'rgba(255,50,10,0)']]); ctx.fill(); }
      if (fire > 0.25) for (let i = 0; i < 18 * fire; i++) { const f = (t / (420 + (i % 7) * 90) + i * 0.37) % 1, x = l + d * ((i * 0.618) % 1) + Math.sin(i * 5) * size * 0.25 * f, y = low - b * 1.5 * f + size * 0.2, e = size * 0.022 * (1 - f) + 0.6 / z; ctx.beginPath(); ctx.arc(x, y, e, 0, 7); ctx.fillStyle = `rgba(255,${200 - Math.round(90 * f)},90,${(1 - f) * fire})`; ctx.fill(); }
      this.app.editor.dirty = true;
    }
    ctx.restore();
  }
  /** The cloud that hangs around its shoulders for a moment as it reaches the speed of sound: a cone about its own axis, from where it gets wide. */
  cloud(ctx, v, s, tilt, z) {
    const m = Math.exp(-(((s.gv - 345) / 40) ** 2)) * Math.min(1, s.pr * 2.4), a = Math.atan2(Math.sin(Math.atan2(s.gy, s.gx) - tilt), Math.cos(Math.atan2(s.gy, s.gx) - tilt)); if (m < 0.05 || Math.abs(a) > 0.5) return;
    const P = v.parts.filter((p) => !p.in && !Rocketry.ITEMS[p.k].side).map((p) => p.hull || Rocketry.outline(p)); if (!P.length) return; const box = P.map((H) => [Math.min(...H.map((q) => q[0])), Math.max(...H.map((q) => q[0])), Math.max(...H.map((q) => q[1])), Math.min(...H.map((q) => q[1]))]), l = Math.min(...box.map((q) => q[0])), r = Math.max(...box.map((q) => q[1])), top = Math.max(...box.map((q) => q[2])), low = Math.min(...box.map((q) => q[3]));
    let y = top; for (let i = 0; i <= 40; i++) { y = top - ((top - low) * i) / 40; const on = box.filter((q) => q[2] >= y && q[3] <= y); if (on.length && Math.max(...on.map((q) => q[1])) - Math.min(...on.map((q) => q[0])) > 0.6 * (r - l)) break; }
    const x = (l + r) / 2, w = (r - l) / 2, len = Math.min(w * 2.2, (y - low) * 0.8, 16), out = w + len * 0.42, sway = 1 + 0.05 * Math.sin(performance.now() / 55); ctx.save(); ctx.translate(x, y); for (const [k, q] of [[1, 0.34], [0.72, 0.4], [0.45, 0.45]]) { const L = len * k * sway, W = w + (out - w) * k, g = ctx.createLinearGradient(0, 0, 0, -L); g.addColorStop(0, `rgba(255,255,255,${q * m})`); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.beginPath(); ctx.moveTo(-w * 1.02, 0); ctx.quadraticCurveTo(-w - (W - w) * 0.75, -L * 0.45, -W, -L); ctx.ellipse(0, -L, W, L * 0.14, 0, Math.PI, 2 * Math.PI); ctx.quadraticCurveTo(w + (W - w) * 0.75, -L * 0.45, w * 1.02, 0); ctx.ellipse(0, 0, w * 1.02, w * 0.12, 0, 0, Math.PI); ctx.closePath(); ctx.fillStyle = g; ctx.fill(); } ctx.restore(); this.app.editor.dirty = true; void z;
  }
  /** From the middle of its weight to the middle of what is seen of it, in the world. It goes over gently when something drops off. */
  middle(e) {
    const v = e.veh; if (!v?.box) return [0, 0]; const B = v.box, x = (B[0] + B[2]) / 2, y = (B[1] + B[3]) / 2, m = this.eye; if (!m || m.id !== e.id || Math.hypot(m.x - x, m.y - y) > 400) this.eye = { id: e.id, x, y }; else { const k = this.app.running ? 0.1 : 1; m.x += (x - m.x) * k; m.y += (y - m.y) * k; } return this.app.world.arm(e, this.eye.x, this.eye.y);
  }
  /** What stood on the ground at first: all of the drawing. l: how high; left, right: from the middle of the first one's weight. */
  drawn(e) { const text = Rocketry.design(e.p), M = (this.sizes ||= new Map()); let s = M.get(text); if (!s) { const V = Rocketry.crafts(Rocketry.read(text)); s = V.length ? { l: Math.max(...V.map((v) => v.box[3])) - Math.min(...V.map((v) => v.box[1])), left: Math.min(...V.map((v) => v.box[0])) - V[0].cx, right: Math.max(...V.map((v) => v.box[2])) - V[0].cx, n: V.length } : { l: 10, left: -2, right: 2, n: 1 }; if (M.size > 40) M.clear(); M.set(text, s); } return s; }
  /** Near another one: the lines its docking ports look along. */
  lines(ctx, w, me, at, z) {
    if (!me.veh || me.down || me.gone) return; const T = me.target && w.one(me.target); if (!T?.veh || T === me || T.gone || Math.hypot(T.X - me.X, T.Y - me.Y) > 400) return; ctx.save(); ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]); for (const [e, col] of [[T, '#30d158'], [me, '#59b4ff']]) for (const p of w.ports(e)) { const [a, b] = at(p.x, p.y), [c, d] = at(p.x + p.nx * 40, p.y + p.ny * 40); ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke(); } ctx.restore(); void z;
  }
  /** Where parts have broken: a flash each. */
  blasts(ctx, w, P, at, z) {
    const L = w.bangs; if (!L?.length) return; const now = performance.now(); w.bangs = L.filter((b) => now - b.at < 1300); for (const b of w.bangs) { if (b.on !== P) continue; const s = (now - b.at) / 1300, a = b.a + w.turnRate(P) * w.t, dt = w.t - b.t, high = b.r > P.R + 60, [x, y] = high ? at(P.X + b.bx + b.vx * dt, P.Y + b.by + b.vy * dt) : at(P.X + b.r * Math.cos(a), P.Y + b.r * Math.sin(a)), r = Math.max(9, b.d * 1.8 * z); if (Math.abs(x) > 5000 || Math.abs(y) > 5000) continue; this.blast(ctx, x, y, r, s, b.a + b.d); this.app.editor.dirty = true; }
  }
  /** The craft and the part at a place on the screen, from the last picture. */
  partAt(sx, sy) {
    const w = this.app.world, V = this.view, e = this.el; if (!V || !w) return null; const X = V.mx + ((sx - V.cx) * V.tx - (sy - V.cy) * V.sux) / V.z, Y = V.my + ((sx - V.cx) * V.ty - (sy - V.cy) * V.suy) / V.z; for (const o of [e, ...w.small.filter((q) => q !== e)]) { if (!o?.veh || o.gone || o.down || Math.hypot(o.X - X, o.Y - Y) > o.veh.R + 2 + 10 / V.z) continue; const c = Math.sin(o.th), s = -Math.cos(o.th), dx = X - o.X, dy = Y - o.Y, x = o.veh.cx + dx * c + dy * s, y = o.veh.cy - dx * s + dy * c, L = Rocketry.layered(o.veh.parts).reverse(), on = (p, m) => { const H = p.hull || Rocketry.outline(p), B = H.map((q) => q[0]), C = H.map((q) => q[1]); return x > Math.min(...B) - m && x < Math.max(...B) + m && y > Math.min(...C) - m && y < Math.max(...C) + m; }, m = 5 / V.z, p = L.find((q) => Rocketry.ACTS[q.k] && on(q, m) && !(q.k === 'fairing' && L.some((r) => r !== q && Rocketry.ACTS[r.k] && on(r, 0)))) || L.find((q) => on(q, 0)); if (p || Math.hypot(o.X - X, o.Y - Y) * V.z < 14) return { o, p }; } return null;
  }
  /** A tap on it: a part does what it is for; another craft becomes the target. */
  tap(sx, sy) {
    const h = this.partAt(sx, sy), app = this.app, me = this.el; if (!h || !me?.veh) return false; if (h.o !== me) { if (!h.o.veh?.ctrl && !this.can(h.o.c)) { this.look(h.o.id); return true; } this.aimAt(h.o.id); app.toast(`Target: ${this.called(h.o)}`, 'Fly this one', () => this.look(h.o.id), 4000); return true; }
    if (!h.p || !Rocketry.ACTS[h.p.k]) return false; if (!this.mine) { this.act('stage'); return true; } if (!app.running) app.setRunning(true); app.world.use(me, h.p.id); this.update(true); app.editor.dirty = true; return true;
  }
  does(p) { const a = Rocketry.ACTS[p.k]; return a === 'light' ? (p.on && p.k === 'engine' ? 'Switch this engine off' : 'Light this engine') : a === 'split' ? 'Let go here' : a === 'arm' ? 'Parachute' : a === 'bare' ? 'Open the fairing' : a === 'undock' ? 'Undock' : p.out ? 'Fold it in' : 'Let it out'; }
  /** One more rocket while all else goes on: it is put on the launch pad (beside what still stands there), and into the workshop. */
  another(like = this.part) {
    const app = this.app, w = app.world, L = app.flights; if (!w?.t) { this.workshop(like); return; } like = like?.type === 'rocket' ? like : L[L.length - 1]; const pad = L.find((c) => c.props.start === 'ground'), e = (pad && w.els.get(pad.id)) || this.el || w.els.get(like?.id), P = (pad && e?.site?.on) || e?.main || w.big[0]; if (!P) return; app.setRunning(false);
    const [x, y] = pad ? [pad.x, pad.y] : [P.c.x, P.c.y - P.R / w.unit], old = like?.props || defaultProps('rocket'), c = { id: uid(), type: 'rocket', x, y, rot: 0, name: app.nextName('rocket'), props: { ...defaultProps('rocket'), ...old, start: 'ground', born: w.t, side: 0, plan: '', wait: 0, pilot: ['orbit', 'dock'].includes(old.pilot) ? old.pilot : 'hand', target: '' } }; const far = w.small.filter((o) => o.veh?.ctrl && !o.gone && !o.down && o.main === P && o.phase !== 'pad' && o.c.type === 'rocket').sort((a, b) => b.veh.M - a.veh.M)[0]; if (far) c.props.target = far.id;
    c.props.side = this.room(c, P); app.scene.components.push(c); app.commit(true); this.id = c.id; this.watch = null; this.workshop(c); app.toast(`${c.name} stands on the launch pad`, null, null, 3500);
  }
  /** How many metres beside the pad there is room for it: at best on the pad itself. */
  room(c, P) {
    const w = this.app.world, s = this.drawn({ p: c.props }), a0 = Math.atan2(-c.y * w.unit - (-P.c.y * w.unit), c.x * w.unit - P.c.x * w.unit), on = w.small.filter((o) => o.veh && !o.gone && o.phase === 'pad' && o.pad.on === P && o.id.split('/')[0] !== c.id).map((o) => { const m = Math.atan2(Math.sin(a0 - o.pad.a), Math.cos(a0 - o.pad.a)) * P.R; return [m + o.veh.box[0] - o.veh.cx, m + o.veh.box[2] - o.veh.cx]; }); for (let i = 0; i < 400; i++) { const m = (i % 2 ? -1 : -1) * i * 3; if (on.every(([l, r]) => m + s.right + 8 < l || m + s.left - 8 > r)) return m; } return 0;
  }
  /** Chooses what it is to meet. */
  aimAt(id) { const e = this.el, c = this.part; if (!e?.veh) return; e.target = id || null; e.met = null; e.berthed = false; if (c && e.c.id === c.id) c.props.target = id && !id.includes('/') ? id : ''; if (id) this.tab = 'target'; this.app.world.ahead = null; this.update(true); this.app.editor.dirty = true; }
  /** A probe: its body, two wings of solar cells, a dish and an engine. */
  probe(ctx, col, px, on, y0) {
    ctx.save(); ctx.translate(0, y0); ctx.lineWidth = 1.2 * px; ctx.strokeStyle = '#5c6066'; const box = (x, y, w, h, f) => { ctx.beginPath(); ctx.rect(x, y, w, h); ctx.fillStyle = f; ctx.fill(); ctx.stroke(); };
    if (on) { const g = ctx.createLinearGradient(0, 0, 0, -7); g.addColorStop(0, 'rgba(255,245,210,0.95)'); g.addColorStop(1, 'rgba(255,130,30,0)'); ctx.beginPath(); ctx.moveTo(-0.5, 0); ctx.quadraticCurveTo(-1.1, -3, 0, -7); ctx.quadraticCurveTo(1.1, -3, 0.5, 0); ctx.fillStyle = g; ctx.fill(); }
    ctx.beginPath(); ctx.moveTo(-0.25, 1.2); ctx.lineTo(-0.6, 0); ctx.lineTo(0.6, 0); ctx.lineTo(0.25, 1.2); ctx.closePath(); ctx.fillStyle = '#3a3d42'; ctx.fill(); ctx.stroke();
    for (const s of [-1, 1]) { box(s > 0 ? 1.2 : -2.2, 3.1, 1, 0.25, '#8b8f96'); for (let i = 0; i < 3; i++) { const x = s > 0 ? 2.2 + i * 2.45 : -4.55 - i * 2.45; box(x, 2.1, 2.35, 2.3, '#1d4f9e'); ctx.beginPath(); for (const k of [0.33, 0.67]) { ctx.moveTo(x + 2.35 * k, 2.1); ctx.lineTo(x + 2.35 * k, 4.4); } ctx.moveTo(x, 3.25); ctx.lineTo(x + 2.35, 3.25); ctx.strokeStyle = 'rgba(170,205,255,0.6)'; ctx.stroke(); ctx.strokeStyle = '#5c6066'; } }
    box(-1.2, 1.2, 2.4, 4, '#e9ebee'); box(-1.2, 2.2, 2.4, 1.1, '#e0b64a'); box(-1.2, 4.5, 2.4, 0.4, col); ctx.beginPath(); ctx.moveTo(0, 5.2); ctx.lineTo(0, 6.1); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-1.5, 6.9); ctx.quadraticCurveTo(0, 5.1, 1.5, 6.9); ctx.closePath(); ctx.fillStyle = '#f4f5f7'; ctx.fill(); ctx.stroke(); ctx.restore();
  }
  /** What stands around the place it starts from. */
  base(ctx, e, P, spin, at, z) {
    if (z < 0.03) return; const R = P.R, a0 = e.site.a + spin, earth = P.rho > 0.5, put = (m) => { const a = a0 - m / R; return at(P.X + R * Math.cos(a), P.Y + R * Math.sin(a)); }, box = (m, w, h, f, up = 0) => { const [x, y] = put(m); if (x < -400 || x > innerWidth + 400) return null; ctx.fillStyle = f; ctx.fillRect(x - (w / 2) * z, y - (h + up) * z, w * z, h * z); return [x, y]; };
    // (as large and as near as the rocket is long: so that it is in sight beside it)
    const l0 = clamp(Math.max(this.drawn(e).l, this.drawn(e).right * 1.2), 10, 110), hall = () => this.shed(ctx, put(Math.max(l0 * 0.98, this.drawn(e).right + 9 + l0 * 0.4)), l0 * 0.8, l0 * 0.72, z);
    if (!earth) { hall(); for (const [m, r] of [[-95, 11], [-70, 7], [-130, 9]]) { const [x, y] = put(m); ctx.beginPath(); ctx.arc(x, y, r * z, Math.PI, 0); ctx.fillStyle = '#d9dce1'; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = '#5a6068'; ctx.fillRect(x - 1.5 * z, y - 3.5 * z, 3 * z, 3.5 * z); } return; }
    box(-268, 60, 34, '#bcc2c9'); box(-215, 34, 18, '#dfe2e6'); box(-215, 34, 3, '#3d6fae', 12); box(Math.max(l0 * 0.5, this.drawn(e).right * 0.7), Math.max(l0, this.drawn(e).right), 1.4, '#9a9ca0'); hall();
    for (const m of [-110, -142]) { const [x, y] = put(m); ctx.beginPath(); ctx.arc(x, y - 13 * z, 10 * z, 0, 7); ctx.fillStyle = '#eceef1'; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; ctx.stroke(); ctx.fillStyle = '#7b8088'; ctx.fillRect(x - 7 * z, y - 4.500 * z, 1.500 * z, 4.500 * z); ctx.fillRect(x + 5.500 * z, y - 4.500 * z, 1.500 * z, 4.500 * z); }
    const t = box(-172, 2.5, 38, '#9ba1a9'); if (t) { ctx.beginPath(); ctx.ellipse(t[0], t[1] - 43 * z, 10 * z, 7 * z, 0, 0, 7); ctx.fillStyle = '#e3e6ea'; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; ctx.stroke(); }
  }
  /** The building the rocket was put together in: a door to the workshop. [x, y]: the middle of its foot on the screen; w, h in metres. */
  shed(ctx, [x, y], w, h, z) {
    const W = w * z, H = h * z, l = x - W / 2, t = y - H, tr = (s) => (WB.l10n ? WB.l10n.t(s) : s), hot = this.atDoor; if (l > innerWidth + 50 || l + W < -50) return; this.door = [l, t, W, H]; const R = (a, b, c, d, f) => { ctx.fillStyle = f; ctx.fillRect(l + a * W, t + b * H, c * W, d * H); };
    R(0, 0, 1, 1, '#d3d7dd'); R(0, 0, 0.06, 1, '#bcc2c9'); R(0.94, 0, 0.06, 1, '#aab0b8'); R(-0.015, -0.035, 1.03, 0.045, '#9aa1aa'); R(0.33, 0.24, 0.34, 0.76, '#39404a'); const g = ctx.createLinearGradient(0, t + H * 0.24, 0, y); g.addColorStop(0, 'rgba(255,190,90,0.15)'); g.addColorStop(1, 'rgba(255,190,90,0.75)'); ctx.fillStyle = g; ctx.fillRect(l + W * 0.33, t + H * 0.24, W * 0.34, H * 0.76);
    ctx.save(); ctx.translate(x, y); ctx.scale(H * 0.62, -H * 0.62); ctx.beginPath(); ctx.moveTo(-0.07, 0.06); ctx.lineTo(-0.07, 0.78); ctx.quadraticCurveTo(-0.06, 0.92, 0, 1); ctx.quadraticCurveTo(0.06, 0.92, 0.07, 0.78); ctx.lineTo(0.07, 0.06); ctx.lineTo(0.13, 0); ctx.lineTo(-0.13, 0); ctx.closePath(); ctx.fillStyle = '#f2f4f7'; ctx.fill(); ctx.fillStyle = TINTS[this.part?.props.color] || '#ff9500'; ctx.fillRect(-0.07, 0.5, 0.14, 0.06); ctx.restore();
    // its sign
    const text = tr('Workshop'), f = clamp(W * 0.085, 11, 26); ctx.font = `700 ${f}px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; const tw = ctx.measureText(text).width, sw = tw + f * 2.6, sh = f * 1.8, sx = x - sw / 2, sy = W > 90 ? t + H * 0.115 - sh / 2 : t - sh - 6; ctx.beginPath(); ctx.roundRect(sx, sy, sw, sh, f * 0.5); ctx.fillStyle = hot ? '#0a84ff' : '#1f5fae'; ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.5; ctx.stroke(); ctx.save(); ctx.translate(sx + f * 0.55, sy + sh / 2 - f * 0.6); ctx.scale(f / 20, f / 20); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.4; ctx.lineCap = ctx.lineJoin = 'round'; ctx.stroke(WRENCH); ctx.restore(); ctx.fillStyle = '#fff'; ctx.fillText(text, sx + f * 2, sy + sh / 2 + 1); this.door = [l, Math.min(t, sy), W, y - Math.min(t, sy)]; if (sw > W) { this.door[0] = sx; this.door[2] = sw; }
    if (hot) { ctx.strokeStyle = '#0a84ff'; ctx.lineWidth = 3; ctx.strokeRect(l - 3, t - 3, W + 6, H + 3); this.label(ctx, tr('Double-click to build your rocket'), x, Math.max(sy, 90) - 16); }
  }
  /** The mouse or a finger at that building. */
  watchDoor() {
    const cv = document.getElementById('canvas'), hit = (e) => { const d = this.on && this.door, r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; return !!d && x > d[0] - 4 && x < d[0] + d[2] + 4 && y > d[1] - 4 && y < d[1] + d[3]; }; let last = 0, down = null;
    const at = (v) => { if (this.atDoor !== v) { this.atDoor = v; cv.style.cursor = v ? 'pointer' : ''; this.app.editor.dirty = true; } }; cv.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch' && (this.on || this.atDoor)) { const d = hit(e); at(d); if (!d && !e.buttons) { const r = cv.getBoundingClientRect(), h = this.on && this.partAt(e.clientX - r.left, e.clientY - r.top), use = h && h.o === this.el && h.p && Rocketry.ACTS[h.p.k] && this.mine ? h.p.id : undefined; if (this.tapped !== use) { this.tapped = use; this.app.editor.dirty = true; } cv.style.cursor = this.on && h && (use !== undefined || h.o !== this.el) ? 'pointer' : ''; } } }); cv.addEventListener('pointerleave', () => at(false)); cv.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
    cv.addEventListener('pointerup', (e) => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 12) return; if (!hit(e)) { const r = cv.getBoundingClientRect(); if (this.on && !e.button) this.tap(e.clientX - r.left, e.clientY - r.top); return; } const now = performance.now(); clearTimeout(this.doorT); if (now - last < 420) { last = 0; at(false); const c = this.part; if (c) this.workshop(c); return; } last = now; if (e.pointerType === 'touch') { at(true); setTimeout(() => at(false), 1600); } });
  }
  act(a) {
    const app = this.app, w = app.world, e = this.el; if (!e) return;
    if (a === 'map') { this.fade(); if (this.on) this.close(); else this.open(this.id); return; }
    if (!e.veh) return;
    if (a === 'over') { if (e.auto || !e.c.id) { e.auto = e.auto ? null : 'land'; if (!e.auto && e.p.pilot !== 'hand') e.p.pilot = 'hand'; e.burn = null; e.todo = null; e.made = null; e.hold = 'f'; e.braking = false; if (!e.auto) e.veh.thr = 0; this.names(); this.update(true); return; } const c = this.part, to = c.props.pilot === 'hand' ? (e.phase === 'pad' && !e.landed ? 'orbit' : 'land') : 'hand'; c.props.pilot = to; app.commit(); const q = this.el; if (q) { q.burn = null; q.hold = 'f'; if (to === 'hand') { if (q.phase === 'up' || q.phase === 'orbit') q.phase = 'fly'; } else if (to === 'land') { q.phase = q.phase === 'pad' ? 'pad' : 'fly'; q.braking = false; } } this.names(); this.update(true); return; }
    if (!e.veh.ctrl) { app.toast('Nothing on board can control it: it needs a crew capsule or a control module', null, null, 4000); return; } if (!this.mine) { app.toast('It flies by itself. Take over first', 'Take over', () => this.act('over'), 4000); return; }
    if (a === 'cut') this.gas(0); else if (a === 'full') this.gas(1); else if (a === 'stage') { w.stage(e); if (!app.running) app.setRunning(true); } this.update(true); app.editor.dirty = true;
  }
  /** Keys while flying, as in other rocket games. Returns true when one was meant for the rocket. */
  key(ev, down) {
    if (!this.el || !this.live || this.app.sheetOpen() || ev.ctrlKey || ev.metaKey || ev.altKey) return false; const c = ev.code, e = this.el;
    if (c === 'KeyM' && this.on !== undefined) { if (down && !ev.repeat) this.act('map'); return true; }
    if (c === 'KeyN' && this.live) { if (down && !ev.repeat) this.toggleDeck(); return true; }
    if (!this.on && !(this.mine && this.app.running)) return false;
    if (c === 'Comma' || c === 'Period') { if (down && !ev.repeat) this.pace(c === 'Period' ? 1 : -1); return true; }
    const push = { KeyI: [1, 0], KeyK: [-1, 0], KeyJ: [0, 1], KeyL: [0, -1] }[c]; if (push) { if (down) this.keys.add(c); else this.keys.delete(c); if (this.mine) this.nudge_([...this.keys]); return true; }
    if (c === 'KeyG') { if (down && !ev.repeat && this.mine && e.veh) for (const p of e.veh.parts.filter((p) => p.k === 'legs')) this.app.world.use(e, p.id); return true; }
    const turn = { ArrowLeft: 1, KeyA: 1, ArrowRight: -1, KeyD: -1 }[c]; if (turn) { if (down) this.keys.add(c); else this.keys.delete(c); const l = [...this.keys].map((k) => ({ ArrowLeft: 1, KeyA: 1, ArrowRight: -1, KeyD: -1 }[k])).filter(Boolean); if (this.mine) e.turnTo = l.length ? l[l.length - 1] : 0; return true; }
    if (c === 'Space' && (this.mine || this.on)) { if (down && !ev.repeat) { if (this.mine) this.act('stage'); else this.app.runPressed(); } return true; }
    if (['KeyW', 'ArrowUp', 'KeyS', 'ArrowDown'].includes(c)) { if (down && e.veh) this.gas((e.veh.thr || 0) + (c === 'KeyW' || c === 'ArrowUp' ? 0.05 : -0.05)); return true; }
    if (c === 'KeyX' || c === 'KeyZ') { if (down) this.act(c === 'KeyX' ? 'cut' : 'full'); return true; }
    if (c === 'BracketRight' || c === 'BracketLeft') { if (down && !ev.repeat) this.other(c === 'BracketRight' ? 1 : -1); return true; }
    if (ev.key === '+' || ev.key === '=') { if (down) this.zoom(1.25); return true; } if (ev.key === '-') { if (down) this.zoom(0.8); return true; }
    return false;
  }
}
