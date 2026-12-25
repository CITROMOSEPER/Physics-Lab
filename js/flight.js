'use strict';
// Rockets seen from beside them, and the workshop they are built in. The view draws what js/space.js has worked out, in its true size, from a landing leg to
// the whole planet; the bar beneath it shows how the flight goes and, when you are the pilot, steers it.

class Flight {
  constructor(app) {
    this.app = app; this.on = false; this.id = null; this.z = 4; this.smoke = []; this.hud = document.getElementById('flight-hud'); this.keys = new Set(); this.shown = 0; this.angle = 0;
    this.buildHud(); this.buildShop();
  }
  /** The rocket it is about, as it flies now. */
  get el() { const e = this.id && this.app.scene.kind === 'space' ? this.app.world?.els.get(this.id) : null; return e?.veh ? e : null; }
  get mine() { return this.el?.p.pilot === 'hand'; }
  /** What the view goes along with: the rocket, or a piece that has dropped off it. */
  get seen() { const e = this.el; if (!e) return null; const d = this.watch && this.app.world.shedding.find((o) => o.id === this.watch && !o.gone); return d && d.main ? d : e; }
  /** On to the next piece that still flies (or stands), and back to the rocket. */
  pieces() { const e = this.el, w = this.app.world; return e ? [e, ...w.shedding.filter((o) => o.from === e.id && !o.gone && (o.id === this.watch || !(o.down && w.t - o.down.t > 60)))] : []; }
  other(step = 1) { const e = this.el; if (!e) return; const L = this.pieces(), i = L.indexOf(this.seen), n = L[(i + step + L.length) % L.length]; this.look(n.id); }
  look(id) { this.watch = id === this.id ? null : id; this.wait = null; this.app.editor.dirty = true; this.update(true); }

  open(id, { run = false, zoom = 0 } = {}) {
    const c = this.app.scene.components.find((o) => o.id === id && o.type === 'rocket'); if (!c) return;
    this.id = id; this.on = true; this.watch = null; this.wait = null; this.leave = 0; this.smoke = []; const e = this.el, L = e ? Math.max(8, Rocketry.length(e.veh)) : 40; this.z = zoom || (this.app.editor.H * 0.34) / L; this.want = this.z; this.app.editor.sel = new Set(); this.app.selectionChanged();
    const S = this.app.scene.settings; if (S.rate > 20) { this.was = [S, S.rate]; S.rate = 10; this.app.updateSpeedTitle(); }       // (on the map it goes on as fast as before)
    if (run) this.app.setRunning(true); this.show();
  }
  close() { this.on = false; const S = this.app.scene.settings; if (this.was?.[0] === S && S.rate === 10) { S.rate = this.was[1]; this.app.updateSpeedTitle(); } this.was = null; this.show(); if (this.el && this.app.scene.settings.follow !== this.id) this.app.track(this.id, true); }
  /** How large (pixels to a metre) things are where the map takes over, and where the map hands back. */
  edge(P) { const H = this.app.editor.H, u = this.app.world.unit; return [Math.min((0.3 * H) / P.R, 130 / u), Math.min((0.95 * H) / P.R, 159 / u)]; }
  /** Out to the map, just as large. */
  toMap(steps = 0) {
    const ed = this.app.editor, u = this.app.world.unit, z = this.z; this.fade(); this.close(); const n = this.app.insets(), m = Math.min(ed.W - n.left - n.right, ed.H - n.top - n.bottom) / 2; ed.centre(this.id, steps || m / (z * u), false); this.app.viewChanged?.();
  }
  /** Zooming in on the map: at a rocket, that ends beside it. Says whether it did. */
  nearer(sx, sy, scale) {
    const app = this.app, w = app.world; if (this.on || app.scene.kind !== 'space' || !w?.small || app.sheetOpen()) return false; const ed = app.editor;
    const at = (e) => { const [x, y] = e.P[0]; return Math.hypot(x * ed.scale + ed.ox - sx, y * ed.scale + ed.oy - sy); }, L = w.small.filter((e) => e.c.type === 'rocket' && e.main && !e.gone && (at(e) < 110 || app.scene.settings.follow === e.id)).sort((a, b) => at(a) - at(b)), e = L[0];
    if (!e || scale / w.unit < this.edge(e.main)[1]) return false;
    this.fade(); const watch = this.id === e.id ? this.watch : null; this.open(e.id, { zoom: scale / w.unit }); this.watch = watch; return true;
  }
  /** One picture turns into the other. */
  fade() { const cv = this.app.editor.cv, r = cv.getBoundingClientRect(), o = document.createElement('canvas'); if (!r.width || document.hidden) return; o.width = cv.width; o.height = cv.height; try { o.getContext('2d').drawImage(cv, 0, 0); } catch { return; } o.className = 'flight-fade'; Object.assign(o.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' }); cv.after(o); requestAnimationFrame(() => requestAnimationFrame(() => { o.style.opacity = 0; })); setTimeout(() => o.remove(), 450); }
  /** The scene has changed: is there still a rocket to look at? */
  check() { if (this.id && !this.app.scene.components.some((o) => o.id === this.id && o.type === 'rocket')) { this.id = null; this.on = false; } if (this.app.scene.kind !== 'space') { this.on = false; this.id = null; } this.show(); }
  show() { document.body.classList.toggle('flight', this.on); this.hud.hidden = !(this.on || (this.id && this.el && !this.app.atStart)); document.body.classList.toggle('flight-bar', !this.hud.hidden); this.app.editor.dirty = true; this.names(); this.update(true); }

  /* ================= the view ================= */
  render(ctx, W, H) {
    const app = this.app, w = app.world, me = this.el; if (!me || !me.main) { this.on = false; this.show(); return; }
    if (this.wait) { const d = w.shedding.find((o) => o.from === me.id && o.auto); if (d) { this.watch = d.id; this.wait = null; } }                 // (an example that wants to show the stage that comes back)
    const e = this.seen;
    const P = e.main, q = w.sight(e), L = Rocketry.length(e.veh), ins = app.insets ? app.insets() : { left: 0, right: 0, top: 0, bottom: 0 }, cx = ins.left + (W - ins.left - ins.right) / 2, cy = ins.top + (H - ins.top - Math.max(ins.bottom, this.hud.offsetHeight + 24)) / 2; this.z *= Math.exp(Math.log(this.want / this.z) * 0.18); const z = this.z, [out] = this.edge(P);
    if (z < out * 1.02 && this.want < z) { this.toMap(); return; }
    if (this.leave && me.phase === 'orbit') { const n = this.leave; this.leave = 0; this.toMap(n); return; }          // (an example that goes on on the map)
    // up on the screen is away from the ground; the middle of the rocket is in the middle
    // (far out it turns until it lies as the map does)
    const ux = q.ux, uy = q.uy, near = clamp(Math.log(z / out) / Math.log(12), 0, 1), k0 = near * near * (3 - 2 * near), B = Math.PI / 2 + Math.atan2(-ux, uy) * k0, sux = Math.cos(B), suy = Math.sin(B), tx = suy, ty = -sux, on = e.phase === 'pad' ? 1 : 1, half = (L / 2) * on, mx = e.X + Math.cos(e.th) * half, my = e.Y + Math.sin(e.th) * half;
    const at = (X, Y) => { const dx = X - mx, dy = Y - my; return [cx + (dx * tx + dy * ty) * z, cy - (dx * sux + dy * suy) * z]; };
    this.sky(ctx, W, H, q, P, at); const spin = w.turnRate(P) * w.t;
    // the ground, as far as it can be seen
    const R = P.R, a0 = Math.atan2(uy, ux), wide = Math.min(Math.PI, ((W + H) / z / R) * 0.9 + 0.02 * Math.sqrt(Math.max(0, q.h) / R) * 20 + 1e-7), N = 160, pts = []; for (let i = 0; i <= N; i++) { const s = (i / N) * 2 - 1, a = a0 - Math.sign(s) * Math.abs(s) ** 1.7 * wide; pts.push(at(P.X + R * Math.cos(a), P.Y + R * Math.sin(a))); }
    if (R * z < 6 * H) { const [x, y] = at(P.X, P.Y); ctx.beginPath(); ctx.arc(x, y, R * z, 0, 7); }
    else { ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(clamp(p[0], -1e5, 1e5), clamp(p[1], -1e5, 1e5)) : ctx.moveTo(clamp(p[0], -1e5, 1e5), clamp(p[1], -1e5, 1e5)))); if (wide < Math.PI) { ctx.lineTo(1e5, H + 1e5); ctx.lineTo(-1e5, H + 1e5); } ctx.closePath(); }
    const [top, deep] = this.soil(P); const g0 = pts[N / 2 | 0]?.[1] ?? H, q2 = ctx.createLinearGradient(0, g0, 0, g0 + Math.max(60, Math.min(H, 4e3 * z))); q2.addColorStop(0, top); q2.addColorStop(1, deep); ctx.fillStyle = q2; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1; ctx.stroke();
    if (k0 < 1) for (const b of w.big) {                                     // (and the bodies look as they do there)
      if (b.gone) continue; const [x, y] = at(b.X, b.Y), a = b === P ? 1 - k0 : 1; if (a < 0.02 || Math.abs(x) > 1e5 || Math.abs(y) > 1e5) continue; const S = z * w.unit; ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); ctx.rotate(B - Math.PI / 2); ctx.scale(S, S); TYPES[b.c.type].draw({ ctx, lw: 1.5 / S, on: '#0a84ff', fg: '#fff' }, b.c, [[0, 0]], b); ctx.restore();
    }
    this.scenery(ctx, W, H, P, a0, spin, at, z, q);
    if (e.site && e.site.on === P) this.launchPad(ctx, e, P, spin, at, z, L);
    this.smokes(ctx, w, P, spin, at, z, q);
    if (z < 0.02) this.path(ctx, w, e, at);
    // the other rockets and the pieces that have dropped off
    const all = [...w.small.filter((o) => o !== e && !o.gone), e];
    for (const o of all) {
      if (o.boom) { this.crashed(ctx, o, w, at, z, P, a0); continue; } const v = o.veh, [x, y] = at(o.X, o.Y), l = v ? Rocketry.length(v) : 6, big = l * z, c = o.c.type === 'rocket' ? o.c.name : ''; if (x < -400 - big || x > W + 400 + big || y < -400 - big || y > H + 400 + big) { if ((o.from === e.id || o.id === e.from || o.from === e.from) && o !== e) this.pointer(ctx, W, H, x, y, o, e); continue; }
      const col = TINTS[o.p.color] || '#ff9500'; let tilt = o.th; if (o === e || v) { o.shown = o.shown === undefined ? o.th : o.shown + Math.atan2(Math.sin(o.th - o.shown), Math.cos(o.th - o.shown)) * (app.running && app.scene.settings.rate <= 20 ? 0.25 : 1); tilt = o.shown; }
      const sx = Math.cos(tilt) * tx + Math.sin(tilt) * ty, sy = Math.cos(tilt) * sux + Math.sin(tilt) * suy, rot = Math.atan2(sx, sy); ctx.save();
      if (big < 14 || !v) { ctx.translate(x, y); ctx.rotate(rot); ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(4.5, 6); ctx.lineTo(-4.5, 6); ctx.closePath(); ctx.fillStyle = o === e ? '#ffffff' : col; ctx.fill(); ctx.strokeStyle = '#0a84ff'; ctx.lineWidth = o === e ? 2 : 0; if (o === e) ctx.stroke(); if (v?.thr > 0 && o.F) { ctx.beginPath(); ctx.moveTo(-3, 7); ctx.lineTo(0, 16); ctx.lineTo(3, 7); ctx.fillStyle = '#ff9f0a'; ctx.fill(); } ctx.restore(); if (c && o !== e) this.label(ctx, c, x, y - 16); continue; }
      ctx.translate(x, y); ctx.rotate(rot); ctx.scale(z, -z);
      if (o.veh.st[0]?.booster && o.veh.alone) this.empty(ctx, o.veh.st[0], col, 1 / z); else Rocketry.draw(ctx, v, { px: 1 / z, color: col, pr: o.see?.pr ?? q.pr, legs: o.phase === 'pad' || (Rocketry.now(v)?.legs && (o.see?.h ?? 1e9) < 2500 && (o.see?.vr ?? 0) < 0), chute: v.full ?? 1, fuel: false });
      if (o.flux > 3e4 && v) { const k = clamp(o.flux / 1.5e6, 0.12, 0.9), go = Math.atan2(o.see.gy, o.see.gx) - o.th, front = Math.cos(go) > 0 ? l : 0, d = Rocketry.widest(v), s = Math.cos(go) > 0 ? 1 : -1, q3 = ctx.createRadialGradient(0, front, d * 0.2, 0, front - s * d * 0.6, d * 1.9); q3.addColorStop(0, `rgba(255,225,170,${k})`); q3.addColorStop(0.5, `rgba(255,120,40,${k * 0.6})`); q3.addColorStop(1, 'rgba(255,70,20,0)'); ctx.beginPath(); ctx.ellipse(0, front - s * d * 0.8, d * 1.5, d * 2, 0, 0, 7); ctx.fillStyle = q3; ctx.fill(); }
      ctx.restore(); if (c && o !== e) this.label(ctx, c, x, y - big - 12);
    }
    // how large things are
    const bar = niceLen(110 / z), bx = ins.left + 18, by = ins.top + 14; ctx.fillStyle = ctx.strokeStyle = q.rho > 0.25 ? 'rgba(0,0,0,0.65)' : 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(bx, by + 6); ctx.lineTo(bx + bar * z, by + 6); ctx.lineTo(bx + bar * z, by); ctx.stroke(); ctx.font = `600 12px ${FONT}`; ctx.textAlign = 'left'; ctx.textBaseline = 'top'; ctx.fillText(bar >= 1000 ? `${bar / 1000} km` : `${bar} m`, bx, by + 11);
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
    if (s < 1.6) { const r = Math.max(26, b.d * 5 * z) * (0.4 + s * 1.6); for (const [k, col] of [[1, 'rgba(255,120,20,'], [0.65, 'rgba(255,200,60,'], [0.35, 'rgba(255,255,230,']]) { ctx.beginPath(); ctx.arc(x, y, r * k, 0, 7); ctx.fillStyle = `${col}${0.7 * (1 - s / 1.6)})`; ctx.fill(); } this.app.editor.dirty = true; }
  }
  label(ctx, t, x, y) { ctx.font = `600 12px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 3; ctx.strokeText(t, x, y); ctx.fillText(t, x, y); }
  /** At the edge: where a stage that is out of sight flies, and how far away it is. */
  pointer(ctx, W, H, x, y, o, e) { if (o.down || o.landed) return; const d = Math.hypot(o.X - e.X, o.Y - e.Y); if (d > 3e6 || this.z < 0.01) return; const px = clamp(x, 60, W - 60), py = clamp(y, 90, H - 180), a = Math.atan2(y - py, x - px); ctx.save(); ctx.translate(px, py); ctx.rotate(a); ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-5, 6); ctx.lineTo(-5, -6); ctx.closePath(); ctx.fillStyle = TINTS[o.p.color] || '#ff9500'; ctx.fill(); ctx.restore(); this.label(ctx, fmtQ(d >= 1e3 ? d / 1e3 : d, d >= 1e3 ? 'km' : 'm', 2), px, py + 16); }
  sky(ctx, W, H, q, P, at) {
    const k = clamp((q.rho / 1.225) ** 0.35, 0, 1), base = P.rho ? { earth: '#6fb6f2', mars: '#d8a47c', venus: '#e7c987', titan: '#d9a441' }[P.p.which] || '#8fc0ea' : '#070a14', col = mix('#070a14', base, k), low = mix('#070a14', mix(base, '#ffffff', 0.35), clamp(k * 1.25, 0, 1)), g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, col); g.addColorStop(1, low); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (k < 0.75) { ctx.fillStyle = '#ffffff'; const turn = Math.atan2(q.uy, q.ux) * 420; for (let i = 0; i < 170; i++) { const x = ((((i * 97.31 + turn * (0.6 + (i % 5) * 0.1)) % W) + W) % W), y = (i * 61.7) % H, s = 0.6 + ((i * 7) % 10) / 9; ctx.globalAlpha = (0.75 - k) * (0.35 + ((i * 13) % 10) / 16); ctx.fillRect(x, y, s, s); } ctx.globalAlpha = 1; }
    // the air's edge, from above
    if (P.rho && q.h > 15e3) { const a0 = Math.atan2(q.uy, q.ux), R = P.R + 5 * P.H, wide = Math.min(Math.PI, ((W + H) / this.z / R) + 0.5); ctx.beginPath(); for (let i = 0; i <= 90; i++) { const a = a0 + (i / 45 - 1) * wide, p = at(P.X + R * Math.cos(a), P.Y + R * Math.sin(a)); ctx[i ? 'lineTo' : 'moveTo'](clamp(p[0], -1e5, 1e5), clamp(p[1], -1e5, 1e5)); } ctx.strokeStyle = base; ctx.globalAlpha = 0.35; ctx.lineWidth = Math.max(3, Math.min(400, 9 * P.H * this.z)); ctx.stroke(); ctx.globalAlpha = 1; }
  }
  soil(P) { return { earth: ['#6fa757', '#4a6b3a'], moon: ['#a9a69f', '#6f6c66'], mars: ['#c26a41', '#7d3f26'], mercury: ['#9c9691', '#5f5a55'], venus: ['#c9a25f', '#7f6237'], io: ['#dccb5a', '#9a8a2c'], titan: ['#b58a3d', '#6d5120'], europa: ['#d9d2c4', '#a39a89'] }[P.p.which] || [P.color === '#111114' ? '#222' : P.color, mix(P.color, '#000000', 0.45)]; }
  /** Bushes, rocks and clouds: fixed to the ground, so that one sees how fast it goes by. */
  scenery(ctx, W, H, P, a0, spin, at, z, q) {
    const green = P.p.which === 'earth', each = (gap, seen, fn) => { if (gap * z < seen) return; const n = Math.ceil(W / z / gap / 2) + 2, k0 = Math.round(((a0 - spin) * P.R) / gap); if (n > 90) return; for (let i = -n; i <= n; i++) { const k = k0 + i, r = Math.abs(Math.sin(k * 127.1 + 3.7) * 43758.5453) % 1; fn(k, r, (s, h) => { const a = ((k + s) * gap) / P.R + spin; return at(P.X + (P.R + h) * Math.cos(a), P.Y + (P.R + h) * Math.sin(a)); }); } };
    if (P.rho > 0.5) each(2600, 40, (k, r, pos) => { const [x, y] = pos(r, 2200 + r * 5200), s = (500 + r * 700) * z; ctx.fillStyle = 'rgba(255,255,255,0.5)'; for (const [a, b, c] of [[0, 0, 1], [-0.7, 0.12, 0.6], [0.75, 0.1, 0.65]]) { ctx.beginPath(); ctx.ellipse(x + a * s, y + b * s, c * s, c * s * 0.32, 0, 0, 7); ctx.fill(); } });
    each(23, 9, (k, r, pos) => { if (r < 0.35) return; const [x, y] = pos(r, 0), s = (green ? 0.8 + r * 2.2 : 0.4 + r * 1.6) * z; ctx.beginPath(); if (green && r > 0.75) { ctx.fillStyle = '#5b4632'; ctx.fillRect(x - s * 0.09, y - s * 1.2, s * 0.18, s * 1.2); ctx.fillStyle = '#3f7a3c'; ctx.moveTo(x - s * 0.7, y - s * 0.7); ctx.lineTo(x, y - s * 3); ctx.lineTo(x + s * 0.7, y - s * 0.7); } else { ctx.fillStyle = green ? '#548a43' : 'rgba(0,0,0,0.2)'; ctx.ellipse(x, y, s, s * 0.6, 0, Math.PI, 0); } ctx.fill(); });
    each(900, 24, (k, r, pos) => { const [x, y] = pos(r, 0), s = (60 + r * 120) * z; ctx.beginPath(); ctx.ellipse(x, y + 1, s * 1.8, s * (green ? 0.35 : 0.22), 0, Math.PI, 0); ctx.fillStyle = green ? 'rgba(74,120,62,0.55)' : 'rgba(0,0,0,0.14)'; ctx.fill(); });
    void q; void H;
  }
  launchPad(ctx, e, P, spin, at, z, L) {
    if (z < 0.25) return; const a = e.site.a + spin, [x, y] = at(P.X + P.R * Math.cos(a), P.Y + P.R * Math.sin(a)); if (x < -900 || x > innerWidth + 900) return; const first = Rocketry.build(Rocketry.read(Rocketry.design(e.p))), l = Rocketry.length(first), d = Rocketry.widest(first); void L; if (e.p.start !== 'ground') return;
    ctx.fillStyle = '#8b8d92'; ctx.fillRect(x - (d + 9) * z, y - 0.2 * z, (2 * d + 18) * z, 1.6 * z); if (l < 9) return; const X = x + (d / 2 + 4.5) * z, h = l * 0.92 * z, b = 3.2 * z; ctx.strokeStyle = '#b8443a'; ctx.lineWidth = Math.max(1, 0.22 * z); ctx.beginPath(); ctx.moveTo(X, y); ctx.lineTo(X, y - h); ctx.moveTo(X + b, y); ctx.lineTo(X + b, y - h); const n = Math.max(3, Math.round(h / b)); for (let i = 0; i < n; i++) { const y1 = y - (h * i) / n, y2 = y - (h * (i + 1)) / n; ctx.moveTo(X, y1); ctx.lineTo(X + b, y2); ctx.moveTo(X, y2); ctx.lineTo(X + b, y2); } if (e.phase === 'pad' && !e.landed) for (const k of [0.55, 0.86]) { ctx.moveTo(X, y - h * k); ctx.lineTo(x + (d / 2) * z, y - h * k); } ctx.stroke();
  }
  smokes(ctx, w, P, spin, at, z, q) {
    const S = this.smoke, now_ = performance.now(), run = this.app.running && this.app.rateNow() <= 20;
    if (run) for (const o of w.small) {
      if (!o.veh || o.main !== P || !(o.F > 0) || !o.see || !(o.see.rho > 0.003) || o.down) { o.puff = null; continue; }
      const v = Rocketry.now(o.veh), d = Math.max(1, (v?.d || 1) * (v?.boost?.on ? 1.8 : 1)), th = o.shown ?? o.th, X = o.X - P.X - 2.2 * d * Math.cos(th), Y = o.Y - P.Y - 2.2 * d * Math.sin(th), r = Math.hypot(X, Y), a = Math.atan2(Y, X) - spin, l = o.puff; o.puff = { r, a, at: now_ }; if (z * d < 1.5) continue;
      const da = l ? Math.atan2(Math.sin(a - l.a), Math.cos(a - l.a)) : 0, far = l ? Math.hypot(r - l.r, da * r) : 0; if (!l || far > 5000 || now_ - l.at > 400) continue;
      const gap = Math.max(d * 0.55, far / 18), n = Math.max(1, Math.min(18, Math.round(far / gap))); if (far < d * 0.2 && Math.random() > 0.35) continue;
      for (let i = 1; i <= n; i++) { const f = i / n; S.push({ r: l.r + (r - l.r) * f + (Math.random() - 0.5) * d * 0.4, a: l.a + da * f + ((Math.random() - 0.5) * d * 0.5) / r, at: l.at + (now_ - l.at) * f, d: Math.max(d, gap * 0.8), k: Math.min(1, o.see.pr * 2 + 0.15) * Math.min(1, (d * 1.6) / gap) }); }
    }
    while (S.length && (now_ - S[0].at > 7000 || S.length > 900)) S.shift();
    for (const s of S) { const t = (now_ - s.at) / 1000, r = s.d * (0.45 + 1.5 * Math.min(t, 1) + 0.6 * t), a = s.a + spin, R = Math.max(P.R + r * 0.3, s.r), [x, y] = at(P.X + R * Math.cos(a), P.Y + R * Math.sin(a)); ctx.beginPath(); ctx.arc(x, y, r * z, 0, 7); ctx.fillStyle = `rgba(236,236,240,${0.24 * s.k * Math.max(0, 1 - t / 7)})`; ctx.fill(); } if (S.length) this.app.editor.dirty = true; void q;
  }
  /** Its orbit, once there is more to see than the rocket. */
  path(ctx, w, e, at) {
    const o = w.orbit(e), P = e.main; if (!o || e.phase === 'pad' || !(o.p > 0)) return; ctx.beginPath(); let on = false; const lim = o.e >= 1 ? Math.acos(-1 / o.e) * 0.98 : Math.PI; for (let i = 0; i <= 240; i++) { const f = -lim + (i / 240) * 2 * lim, r = o.p / (1 + o.e * Math.cos(f)); if (r < P.R * 0.999 || r > P.soi * 1.5) { on = false; continue; } const p = at(P.X + r * Math.cos(f + o.w), P.Y + r * Math.sin(f + o.w)); if (on) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); on = true; } ctx.strokeStyle = '#4aa8ff'; ctx.lineWidth = 1.8; ctx.setLineDash([7, 5]); ctx.stroke(); ctx.setLineDash([]);
    for (const [f, t] of [[0, o.near], [Math.PI, o.far]]) if (t < Infinity && t > P.R && t < P.soi * 1.5) { const [x, y] = at(P.X + t * Math.cos(f + o.w), P.Y + t * Math.sin(f + o.w)); ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fillStyle = '#4aa8ff'; ctx.fill(); this.label(ctx, fmtQ((t - P.R) / 1000, 'km'), x, y - 14); }
  }
  /** An empty side booster by itself. */
  empty(ctx, s, col, px) { const d = s.d, l = s.len - 1.6 * d; ctx.lineWidth = 1.2 * px; ctx.strokeStyle = '#5c6066'; ctx.beginPath(); ctx.rect(-d / 2, 0.8 * d, d, l); ctx.fillStyle = '#d5d8dd'; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-d / 2, 0.8 * d + l); ctx.lineTo(0, 0.8 * d + l + d * 1.1); ctx.lineTo(d / 2, 0.8 * d + l); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-d * 0.14, 0.9 * d); ctx.lineTo(-d * 0.4, 0); ctx.lineTo(d * 0.4, 0); ctx.lineTo(d * 0.14, 0.9 * d); ctx.fillStyle = '#3a3d42'; ctx.fill(); }
  zoom(f) { const P = this.seen?.main; this.want = clamp(this.want * f, P ? this.edge(P)[0] * 0.8 : 1e-6, 60); this.app.editor.dirty = true; }

  /* ================= the bar ================= */
  buildHud() {
    const H = this.hud; if (!H) return;
    H.innerHTML = `<div class="fh-nums"></div><canvas class="fh-dial" width="168" height="168" aria-hidden="true"></canvas>
      <div class="fh-steer"><div class="fh-row"><button class="ibtn" data-turn="1" title="Turn left (A)" aria-label="Turn left">${ICONS.rotl}</button><button class="ibtn" data-turn="-1" title="Turn right (D)" aria-label="Turn right">${ICONS.rotate}</button></div><span class="fh-hold"></span></div>
      <div class="fh-gas"><div class="fslider" id="fh-thr" role="slider" tabindex="0" aria-label="Throttle"><div class="fslider-fill"></div><output></output></div><div class="fh-row"><button class="pill-btn quiet" data-act="cut" title="Cut the engine (X)">Off</button><button class="pill-btn quiet" data-act="full" title="Full throttle (Z)">Full</button></div></div>
      <div class="fh-stages"></div><div class="fh-main"><button class="pill-btn fh-stage" data-act="stage" title="Next stage (Space)"></button><button class="pill-btn quiet" data-act="over"></button><span class="fh-watch" title="What the view goes along with ([ and ])"></span><button class="pill-btn quiet" data-act="map" title="Between the flight and the map (M)"></button></div>`;
    const $h = (s) => H.querySelector(s); this.dial = $h('.fh-dial'); this.nums = $h('.fh-nums'); this.stages = $h('.fh-stages');
    for (const b of H.querySelectorAll('[data-turn]')) { const go = (v) => { const e = this.el; if (e) e.turnTo = v; }; b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); try { b.setPointerCapture(ev.pointerId); } catch { /* ignore */ } go(+b.dataset.turn); }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(k, () => go(0)); }
    for (const b of H.querySelectorAll('[data-act]')) b.onclick = () => this.act(b.dataset.act);
    this.thr = this.app.slider($h('#fh-thr'), { get: () => this.el?.veh.thr || 0, set: (t) => this.gas(t), text: () => `${Math.round((this.el?.veh.thr || 0) * 100)}%`, end: () => {} }) || $h('#fh-thr'); this.thrEl = $h('#fh-thr'); this.thrOut = $h('#fh-thr output');
  }
  /** What the ways to point are called (a dropdown). */
  names() { const host = this.hud?.querySelector('.fh-hold'), e = this.el; if (!host || !e) return; const L = { '': 'Points freely', f: 'Points forward', b: 'Points backward', u: 'Points up', l: 'Points level' }; if (host.firstChild && this.held === e.hold) return; this.held = e.hold; host.replaceChildren(this.app.dropdown(Object.entries(L).map(([value, label]) => ({ value, label })), e.hold, (v) => { const q = this.el; if (q) { q.hold = v; this.held = v; } })); }
  /** The rocket and what has dropped off it: which one to go along with. */
  choose() {
    const host = this.hud.querySelector('.fh-watch'), L = this.on ? this.pieces() : [], key = L.length > 1 ? L.map((o) => o.id).join() : ''; if (this.choice !== key) { this.choice = key; host.replaceChildren(...(key ? [this.app.dropdown(L.map((o) => ({ value: o.id, label: this.called(o) })), this.seen.id, (v) => this.look(v))] : [])); this.shownPiece = this.seen?.id; }
    else if (key && this.shownPiece !== this.seen.id) { this.shownPiece = this.seen.id; host.firstChild.setValue(this.seen.id); }
  }
  called(o) { return o.id === this.id ? 'The rocket' : o.of?.side ? (o.of.side > 0 ? `Side boosters, stage ${o.of.n}: left` : `Side boosters, stage ${o.of.n}: right`) : `Stage ${o.of?.n || 1}`; }
  gas(t) { const e = this.el; if (!e || !this.mine) return; e.veh.thr = clamp(t, 0, 1); this.app.world.ahead = null; this.app.editor.dirty = true; }
  act(a) {
    const app = this.app, w = app.world, e = this.el; if (!e) return;
    if (a === 'map') { this.fade(); if (this.on) this.close(); else this.open(this.id); return; }
    if (a === 'over') { const c = app.scene.components.find((o) => o.id === this.id), to = c.props.pilot === 'hand' ? (e.phase === 'pad' && !e.landed ? 'orbit' : 'land') : 'hand'; c.props.pilot = to; app.commit(); const q = this.el; if (q) { q.burn = null; q.hold = 'f'; if (to === 'hand') { if (q.phase === 'up' || q.phase === 'orbit') q.phase = 'fly'; } else if (to === 'land') { q.phase = q.phase === 'pad' ? 'pad' : 'fly'; q.braking = false; } } this.names(); this.update(true); return; }
    if (!this.mine) { app.toast('It flies by itself. Take over first', 'Take over', () => this.act('over'), 4000); return; }
    if (a === 'cut') this.gas(0); else if (a === 'full') this.gas(1); else if (a === 'stage') { w.stage(e); if (!app.running) app.setRunning(true); } this.update(true); app.editor.dirty = true;
  }
  /** Keys while flying, as in other rocket games. Returns true when one was meant for the rocket. */
  key(ev, down) {
    if (!this.el || !(this.on || !this.hud.hidden) || this.app.sheetOpen() || ev.ctrlKey || ev.metaKey || ev.altKey) return false; const c = ev.code, e = this.el;
    if (c === 'KeyM' && this.on !== undefined) { if (down && !ev.repeat) this.act('map'); return true; }
    if (!this.on && !(this.mine && this.app.running)) return false;
    const turn = { ArrowLeft: 1, KeyA: 1, ArrowRight: -1, KeyD: -1 }[c]; if (turn) { if (down) this.keys.add(c); else this.keys.delete(c); const l = [...this.keys].map((k) => ({ ArrowLeft: 1, KeyA: 1, ArrowRight: -1, KeyD: -1 }[k])); if (this.mine) e.turnTo = l.length ? l[l.length - 1] : 0; return true; }
    if (c === 'Space' && (this.mine || this.on)) { if (down && !ev.repeat) { if (this.mine) this.act('stage'); else this.app.runPressed(); } return true; }
    if (['KeyW', 'ArrowUp', 'KeyS', 'ArrowDown'].includes(c)) { if (down) this.gas((e.veh.thr || 0) + (c === 'KeyW' || c === 'ArrowUp' ? 0.05 : -0.05)); return true; }
    if (c === 'KeyX' || c === 'KeyZ') { if (down) this.act(c === 'KeyX' ? 'cut' : 'full'); return true; }
    if (c === 'BracketRight' || c === 'BracketLeft') { if (down && !ev.repeat) this.other(c === 'BracketRight' ? 1 : -1); return true; }
    if (ev.key === '+' || ev.key === '=') { if (down) this.zoom(1.25); return true; } if (ev.key === '-') { if (down) this.zoom(0.8); return true; }
    return false;
  }
  /** Brings the bar up to date (some eight times a second). */
  update(force) {
    const app = this.app; if (!this.el || this.hud.hidden || !this.el.main) { if (this.hud && !this.hud.hidden && !this.el) this.hud.hidden = true; return; } const e = this.on ? this.seen : this.el, w = app.world, q = w.sight(e), o = w.orbit(e), v = e.veh, s = Rocketry.now(v), mine = this.mine, low = q.h < 0.02 * q.P.R || e.phase === 'pad', still = e.phase === 'pad' || !!e.down; void force;
    const km_ = (m) => (m === Infinity ? '∞' : Math.abs(m) < 1e4 ? fmtQ(Math.round(m), 'm') : fmtQ(m / 1000, 'km', 4)), ms = (x) => (Math.abs(x) < 1000 ? fmtQ(+x.toFixed(Math.abs(x) < 10 ? 1 : 0), 'm/s') : fmtQ(x / 1000, 'km/s'));
    const rows = [['Height', km_(Math.max(0, q.h))], [low ? 'Speed over ground' : 'Speed in orbit', ms(low ? q.gv : Math.hypot(q.vx, q.vy))], ['Climbs with', ms(still ? 0 : q.vr)], ['Highest', still ? '—' : km_(o.far - q.P.R)], ['Lowest', still ? '—' : o.near < q.P.R ? 'in the ground' : km_(o.near - q.P.R)], ['Feels', `${((still ? q.g : e.felt || 0) / 9.80665).toFixed(1)} g`]];
    if (this.nums.childElementCount !== rows.length) this.nums.innerHTML = rows.map(() => '<div><span></span><b></b></div>').join(''); rows.forEach(([a, b], i) => { const d = this.nums.children[i]; if (d.firstChild.textContent !== a && d.dataset.k !== a) { d.firstChild.textContent = a; d.dataset.k = a; } if (d.lastChild.dataset.v !== b) { d.lastChild.textContent = b; d.lastChild.dataset.v = b; } });
    const sc = app.settings.scope ? document.getElementById('scope')?.getBoundingClientRect() : null; this.hud.style.bottom = `${sc && sc.top < innerHeight && sc.width ? Math.round(innerHeight - sc.top + 10) : 12}px`; document.documentElement.style.setProperty('--flight-b', `${Math.round(innerHeight - this.hud.getBoundingClientRect().top + 10)}px`); this.choose();
    this.nums.classList.toggle('hot', (e.hot || 0) > 1); this.hud.classList.toggle('auto', !mine);
    this.thrEl.style.setProperty('--t', v.thr || 0); this.thrOut.textContent = `${Math.round((v.thr || 0) * 100)}%`;
    const st = v.st.slice(v.i).map((x, k) => ({ f: x.cap ? x.fuel / x.cap : null, b: x.boost ? x.boost.fuel / x.boost.cap : null, n: v.i + k + 1 })).reverse(), key = st.map((x) => `${x.n}${x.f === null ? '-' : Math.round(x.f * 40)}${x.b === null ? '' : 'b' + Math.round(x.b * 40)}`).join(); if (this.stKey !== key) { this.stKey = key; this.stages.innerHTML = st.map((x) => `<div class="fh-st${x.n === v.i + 1 ? ' on' : ''}"><i>${x.n}</i><span style="--f:${x.f ?? 0}" class="${x.f === null ? 'none' : ''}"></span>${x.b !== null ? `<span style="--f:${x.b}" class="b"></span>` : ''}</div>`).join(''); }
    const next = e !== this.el ? '—' : e.down ? 'Lost' : !s ? '—' : !s.lit && s.Fv > 0 ? (e.phase === 'pad' ? 'Launch' : 'Light the engine') : s.boost ? 'Drop the boosters' : v.i < v.st.length - 1 ? 'Separate the stage' : s.chute && !v.armed ? 'Parachute' : v.armed && !v.open ? 'Parachute is ready' : '—', B = this.hud.querySelector('.fh-stage'); if (B.dataset.k !== next) { B.dataset.k = next; B.textContent = next; } B.disabled = ['Lost', '—', 'Parachute is ready'].includes(next);
    const O = this.hud.querySelector('[data-act="over"]'), t = mine ? (e.phase === 'pad' && !e.landed ? 'Let it fly itself' : 'Let it land itself') : 'Take over'; O.disabled = !!this.el.down; if (O.dataset.k !== t) { O.dataset.k = t; O.textContent = t; } const M_ = this.hud.querySelector('[data-act="map"]'), m = this.on ? 'Map' : 'Flight'; if (M_.dataset.k !== m) { M_.dataset.k = m; M_.textContent = m; } if (this.held !== e.hold) this.names(); this.drawDial(e, q);
  }
  /** Which way it points, against up, and where it goes (green). */
  drawDial(e, q) {
    const c = this.dial.getContext('2d'), R = 84, dark = document.documentElement.dataset.theme === 'dark', up = Math.atan2(q.uy, q.ux); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 168, 168); c.translate(R, R); c.beginPath(); c.arc(0, 0, 78, 0, 7); c.fillStyle = dark ? '#2b2f3a' : '#dfe9f6'; c.fill(); c.save(); c.clip(); c.fillStyle = dark ? '#4a3b2c' : '#d8c4a6'; c.fillRect(-R, 0, 2 * R, R); c.restore(); c.strokeStyle = dark ? '#555' : '#9aa3ad'; c.lineWidth = 2; for (let i = 0; i < 24; i++) { const a = (i * Math.PI) / 12, l = i % 6 ? 6 : 12; c.beginPath(); c.moveTo(78 * Math.cos(a), 78 * Math.sin(a)); c.lineTo((78 - l) * Math.cos(a), (78 - l) * Math.sin(a)); c.stroke(); }
    const mark = (a, col, back) => { const z = up - a + 0, x = Math.sin(z) * 62, y = -Math.cos(z) * 62; c.beginPath(); c.arc(x, y, 8, 0, 7); c.strokeStyle = col; c.lineWidth = 3; c.stroke(); if (back) { c.beginPath(); c.moveTo(x - 5, y - 5); c.lineTo(x + 5, y + 5); c.moveTo(x + 5, y - 5); c.lineTo(x - 5, y + 5); c.stroke(); } }; const low = q.h < 0.02 * q.P.R, gx = low ? q.gx : q.vx, gy = low ? q.gy : q.vy; if (Math.hypot(gx, gy) > 1) { const a = Math.atan2(gy, gx); mark(a, '#30b553'); mark(a + Math.PI, '#30b553', true); }
    c.rotate(up - (e.shown ?? e.th)); c.beginPath(); c.moveTo(0, -46); c.quadraticCurveTo(13, -26, 11, 30); c.lineTo(-11, 30); c.quadraticCurveTo(-13, -26, 0, -46); c.fillStyle = '#ffffff'; c.fill(); c.strokeStyle = '#0a84ff'; c.lineWidth = 3.5; c.stroke(); if (e.veh.thr > 0 && e.F) { c.beginPath(); c.moveTo(-8, 32); c.lineTo(0, 32 + 26 * e.veh.thr); c.lineTo(8, 32); c.fillStyle = '#ff9f0a'; c.fill(); }
  }

  /* ================= the workshop ================= */
  buildShop() {
    const S = document.getElementById('workshop'); if (!S) return; this.cv = S.querySelector('canvas'); this.sel = -1; const list = S.querySelector('#ws-parts'); list.innerHTML = '';
    for (const group of ['Top', 'Structure', 'Engines and boosters']) { const h = document.createElement('h3'); h.textContent = group; list.appendChild(h); const g = document.createElement('div'); g.className = 'ws-grid'; list.appendChild(g); for (const [k, T] of Object.entries(Rocketry.ITEMS)) if (T.in === group) { const b = document.createElement('button'); b.className = 'ws-part'; b.title = `${T.name} — ${T.desc}`; b.dataset.k = k; b.innerHTML = '<canvas width="96" height="96"></canvas><span></span>'; b.lastChild.textContent = T.name; g.appendChild(b); this.icon(b.firstChild, k); this.dragPart(b, k); } }
    this.cv.addEventListener('pointerdown', (e) => { const i = this.under(e); this.sel = i; this.refresh(); if (i < 0) return; const id = e.pointerId, y0 = e.clientY; let moved = false; try { this.cv.setPointerCapture(id); } catch { /* ignore */ } const move = (q) => { if (!moved && Math.abs(q.clientY - y0) < 6) return; moved = true; this.gap = this.gapAt(q); this.paint(); }, up = () => { this.cv.removeEventListener('pointermove', move); this.cv.removeEventListener('pointerup', up); this.cv.removeEventListener('pointercancel', up); if (moved && this.gap !== null) { const it = this.items.splice(i, 1)[0], to = this.gap > i ? this.gap - 1 : this.gap; this.items.splice(to, 0, it); this.sel = to; this.gap = null; this.keep(); } this.gap = null; this.paint(); }; this.cv.addEventListener('pointermove', move); this.cv.addEventListener('pointerup', up); this.cv.addEventListener('pointercancel', up); });
    S.addEventListener('keydown', (e) => { if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel >= 0 && !/INPUT|TEXTAREA/.test(document.activeElement?.tagName)) { e.preventDefault(); e.stopPropagation(); this.remove(); } });
    S.querySelector('#ws-fly').onclick = () => { this.app.closeSheet('#workshop'); const c = this.comp; if (c) { this.app.resetSim(); this.open(c.id); } }; addEventListener('resize', () => { if (S.classList.contains('open')) this.paint(); });
  }
  icon(cv, k) { const v = Rocketry.build([...(k === 'sep' ? [{ k: 'engine', kind: 'kerovac', n: 1 }] : []), { k, ...Object.fromEntries(Rocketry.ITEMS[k].props.map((p) => [p.key, p.def])), ...(k === 'tank' ? { d: 3, f: 30 } : k === 'boost' ? { f: 25, d: 1.6 } : k === 'sep' || k === 'shield' ? { d: 4 } : k === 'chute' ? { A: 1000 } : {}) }, ...(['fins', 'legs', 'boost'].includes(k) ? [{ k: 'tank', d: k === 'boost' ? 1.6 : 2.4, f: k === 'boost' ? 14 : 14 }] : [])]), L = Math.max(1, Rocketry.length(v)), w = Rocketry.widest(v) * (k === 'legs' ? 2.4 : k === 'fins' ? 1.9 : 1), s = Math.min((['fins', 'boost'].includes(k) ? 62 : 78) / L, 80 / w), c = cv.getContext('2d'); c.translate(48, 48 + (L * s) / 2); c.scale(s, -s); Rocketry.draw(c, v, { px: 2 / s, color: '#ff9500', legs: true }); }
  workshop(c) { this.comp = c; this.items = Rocketry.read(Rocketry.design(c.props)); this.sel = -1; this.gap = null; const S = document.getElementById('workshop'); this.app.openSheet('#workshop'); const P = Object.entries(Rocketry.PRESETS).map(([value, v]) => ({ value, label: v[0] })), host = S.querySelector('#ws-pick'); host.replaceChildren(this.app.dropdown([...P, { value: 'own', label: 'Your own' }], c.props.which, (v) => { if (v !== 'own') { c.props.which = v; this.items = Rocketry.read(Rocketry.PRESETS[v][1]); this.sel = -1; this.app.commit(); this.app.refreshInspector(true); this.refresh(); } })); this.pick = host.firstChild; this.refresh(); requestAnimationFrame(() => this.paint()); }
  /** The design has changed: into the scene (an undo step). */
  keep() { const c = this.comp = this.app.scene.components.find((o) => o.id === this.comp.id) || this.comp; c.props.which = 'own'; c.props.design = Rocketry.write(this.items); this.pick?.setValue?.('own'); this.app.commit(); this.app.refreshInspector(true); this.refresh(); }
  add(k, at) { const it = { k }; for (const p of Rocketry.ITEMS[k].props) it[p.key] = p.def; const near = this.items[clamp(at ?? this.sel, 0, this.items.length - 1)]; const wide = this.items.slice().sort((a, b) => Math.abs(this.items.indexOf(a) - (at ?? this.sel)) - Math.abs(this.items.indexOf(b) - (at ?? this.sel))).find((o) => o.d && o.k !== 'boost'); void near; if (it.d !== undefined && wide && k !== 'boost') it.d = wide.d; const i = at ?? (k === 'chute' || (k === 'cone' && !this.items.some((o) => o.k === 'cone')) ? 0 : this.sel >= 0 ? this.sel + 1 : this.items.length); if (this.items.length >= 40) return; this.items.splice(i, 0, it); this.sel = i; this.keep(); }
  remove() { if (this.sel < 0) return; this.items.splice(this.sel, 1); this.sel = Math.min(this.sel, this.items.length - 1); this.keep(); }
  /** A part from the list goes on the rocket where it is let go; a tap only says what it is. By touch, hold it for a moment first (or pull it sideways): the list scrolls. */
  dragPart(b, k) {
    b.addEventListener('touchmove', (e) => { if (this.held_) e.preventDefault(); }, { passive: false }); b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('pointerdown', (e) => {
      if (e.button) return; const x0 = e.clientX, y0 = e.clientY, touch = e.pointerType === 'touch'; let ghost = null, gone = false;
      const lift = (q) => { this.held_ = true; ghost = b.firstChild.cloneNode(); ghost.className = 'ws-ghost'; document.body.appendChild(ghost); this.icon(ghost, k); place(q); }, place = (q) => { ghost.style.left = q.clientX + 'px'; ghost.style.top = q.clientY + 'px'; this.gap = this.over(q) ? this.gapAt(q) : null; this.paint(); };
      const timer = touch ? setTimeout(() => { if (!gone && !ghost) { lift(e); try { navigator.vibrate?.(8); } catch { /* ignore */ } } }, 260) : 0;
      const move = (q) => { if (q.pointerId !== e.pointerId) return; if (ghost) { place(q); return; } const dx = Math.abs(q.clientX - x0), dy = Math.abs(q.clientY - y0); if (Math.hypot(dx, dy) < 8) return; if (touch && dy > dx) { clearTimeout(timer); gone = true; return; } if (!gone) lift(q); };
      const up = (q) => { if (q.pointerId !== e.pointerId) return; clearTimeout(timer); this.held_ = false; removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); if (!ghost) { if (q.type === 'pointerup' && !gone) this.tell(k); return; } ghost.remove(); const g = q.type === 'pointerup' ? this.gap : null; this.gap = null; if (g !== null) this.add(k, g); else this.paint(); };
      addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    });
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.add(k); });
  }
  /** What a part in the list is for. */
  tell(k) { this.sel = -1; this.about = k; this.refresh(); this.about = null; }
  over(e) { const r = this.cv.getBoundingClientRect(); return e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; }
  under(e) { const r = this.cv.getBoundingClientRect(), y = e.clientY - r.top, x = e.clientX - r.left; let best = -1, d = 12; for (const [i, a, b, l, m] of this.spots || []) { if (x < l - 6 || x > m + 6) continue; const q = y < a ? a - y : y > b ? y - b : 0; if (q < d || (q === 0 && d === 0 && b - a < 20)) { d = q; best = i; } } return best; }
  /** Between which two parts a height on the picture is: the number of the one beneath. */
  gapAt(e) { const y = e.clientY - this.cv.getBoundingClientRect().top; let i = 0; for (const [k, a, b] of (this.spots || []).slice().sort((p, q) => p[0] - q[0])) if (y > (a + b) / 2) i = k + 1; return i; }
  paint() {
    const cv = this.cv, r = cv.getBoundingClientRect(), dpr = devicePixelRatio || 1; if (!r.width) return; cv.width = r.width * dpr; cv.height = r.height * dpr; const c = cv.getContext('2d'); c.scale(dpr, dpr); const v = Rocketry.build(this.items), L = Math.max(2, Rocketry.length(v)), W = Rocketry.widest(v), s = Math.min((r.height - 56) / L, (r.width - 70) / (W * 1.5), 34), y0 = r.height - 22 - Math.max(0, (r.height - 56 - L * s) / 2); this.spots = []; if (!this.items.length) return;
    c.save(); c.translate(r.width / 2, y0); c.scale(s, -s); Rocketry.draw(c, v, { px: 1 / s, color: TINTS[this.comp.props.color] || '#ff9500', legs: true, sel: this.sel }); c.restore(); let y = 0; const ink = getComputedStyle(cv).color; for (let j = 0; j < v.st.length; j++) { const S = v.st[j]; for (const it of S.items) { const flat = it.k === 'fins' || it.k === 'legs' || it.k === 'boost', h = it.k === 'boost' ? S.boost.one : flat ? it.d : it.len, w = it.k === 'boost' ? S.d + 2.4 * it.d : flat ? it.d * 2 : it.d, a = y0 - (y + it.at + h) * s, b = y0 - (y + it.at) * s; this.spots.push(flat ? [it.from, a, b, r.width / 2 + (S.d / 2) * s, r.width / 2 + (w / 2) * s] : [it.from, a, b, r.width / 2 - (w / 2) * s, r.width / 2 + (w / 2) * s]); } c.strokeStyle = ink; c.globalAlpha = 0.35; c.lineWidth = 1; const x = r.width / 2 + ((W / 2) * 1.15) * s + 10; c.beginPath(); c.moveTo(x, y0 - y * s - 2); c.lineTo(x + 6, y0 - y * s - 2); c.lineTo(x + 6, y0 - (y + S.len) * s + 2); c.lineTo(x, y0 - (y + S.len) * s + 2); c.stroke(); c.globalAlpha = 0.8; c.fillStyle = ink; c.font = `600 12px ${FONT}`; c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillText(String(j + 1), x + 11, y0 - (y + S.len / 2) * s); c.globalAlpha = 1; y += S.len; }
    if (this.gap !== null && this.gap !== undefined) { const q = this.spots.filter((p) => !['fins', 'legs', 'boost'].includes(this.items[p[0]].k)).sort((a, b) => a[0] - b[0]), above = q.filter((p) => p[0] < this.gap).pop(), y1 = above ? above[2] : q[0]?.[1] ?? y0; c.strokeStyle = '#0a84ff'; c.lineWidth = 3; c.beginPath(); c.moveTo(r.width / 2 - (W / 2) * s - 24, y1); c.lineTo(r.width / 2 + (W / 2) * s + 24, y1); c.stroke(); }
  }
  refresh() {
    const S = document.getElementById('workshop'), app = this.app, box = S.querySelector('#ws-values'), it = this.items[this.sel], esc = escapeHtml; this.paint(); box.innerHTML = '';
    const head = document.createElement('h3'); const about = !it && this.about ? Rocketry.ITEMS[this.about] : null; head.textContent = it ? Rocketry.ITEMS[it.k].name : about ? about.name : 'The part you choose'; box.appendChild(head); const g = document.createElement('div'); g.className = 'group ws-props'; box.appendChild(g);
    if (it) { const T = Rocketry.ITEMS[it.k], v = Rocketry.build(this.items), own = v.st.flatMap((s) => s.items).find((q) => q.from === this.sel); const p0 = document.createElement('p'); p0.className = 'note'; p0.textContent = T.desc; g.appendChild(p0); for (const p of T.props) { const set = (x) => { it[p.key] = x; this.keep(); }; app.row(g, p.label, p.type === 'select' ? app.dropdown(p.options.map((o) => ({ value: o, label: p.names[o] })), it[p.key], set) : app.numberInput(it[p.key], p.unit, set, { min: p.min, max: p.max, int: p.type === 'int' })); } const w = app.row(g, 'Weighs, with its fuel', document.createElement('span')); w.lastChild.className = 'ival'; w.lastChild.textContent = fmtQ(T.mass(own) + (it.k === 'tank' ? it.f : it.k === 'boost' ? it.n * it.f : 0), 't'); if (it.k === 'engine') { const E = Rocketry.ENGINES[it.kind], q = app.row(g, 'Thrust, at the ground and in space', document.createElement('span')); q.lastChild.className = 'ival'; q.lastChild.textContent = `${fmtQ(E[1] * it.n, 'kN')} · ${fmtQ(E[2] * it.n, 'kN')}`; }
      app.actions(g, [['back', 'Up', () => { if (this.sel > 0) { const a = this.items; [a[this.sel - 1], a[this.sel]] = [a[this.sel], a[this.sel - 1]]; this.sel--; this.keep(); } }], ['chevron', 'Down', () => { if (this.sel < this.items.length - 1) { const a = this.items; [a[this.sel + 1], a[this.sel]] = [a[this.sel], a[this.sel + 1]]; this.sel++; this.keep(); } }], ['close', 'Delete', () => this.remove(), 'danger']]); }
    else for (const t of [...(about ? [about.desc] : []), about ? 'Drag it onto the rocket, to where it is to go.' : 'Drag parts from the list onto the rocket. Click one on the rocket to change it, drag it to move it. Each separator ends a stage.']) { const p = document.createElement('p'); p.className = 'note'; p.textContent = t; g.appendChild(p); }
    // what each stage can do
    const v = Rocketry.build(this.items), L = Rocketry.phases(v), e = app.world?.els?.get(this.comp.id), g0 = e?.main ? e.main.mu / e.main.R ** 2 : 9.80665, air = !e?.main || e.main.rho > 0.1, total = L.reduce((s, o) => s + o.dv, 0), T = S.querySelector('#ws-stages');
    const ground = this.comp.props.start === 'ground';      // (one that starts up there need not lift itself)
    T.innerHTML = `<table><thead><tr><th>Stage</th><th>Mass</th><th>Thrust to weight</th><th>Burns for</th><th>Speed change</th></tr></thead><tbody>${L.map((o, i) => { const tw = (i === 0 && air ? o.Fs : o.F) / o.m0 / g0; return `<tr><td>${o.stage + 1}${o.boost ? ' <small>+</small>' : ''}</td><td>${esc(fmtQ(o.m0 / 1000, 't'))}</td><td class="${ground && i === 0 && tw < 1.05 ? 'bad' : ''}">${tw.toFixed(2)}</td><td>${esc(longTime(o.t))}</td><td>${esc(fmtQ(o.dv / 1000, 'km/s'))}</td></tr>`; }).join('')}</tbody><tfoot><tr><td colspan="4">Together</td><td>${esc(fmtQ(total / 1000, 'km/s'))}</td></tr></tfoot></table>`;
    const notes = []; if (ground && L[0] && (air ? L[0].Fs : L[0].F) / L[0].m0 / g0 < 1.05) notes.push('Too heavy: its thrust doesn’t lift it off the ground'); if (!L.length) notes.push('It needs a tank and an engine beneath it in the same stage'); else if (v.st.some((s) => s.cap > 0 && !s.Fv)) notes.push('A stage has fuel but no engine'); else if (v.st.some((s) => s.Fv > 0 && !s.cap)) notes.push('A stage has an engine but no fuel'); notes.push('Into a low orbit takes about 9 km/s from the Earth, 1.8 from the Moon, 3.8 from Mars'); const N = S.querySelector('#ws-notes'); N.innerHTML = ''; for (const t of notes) { const p = document.createElement('p'); p.className = 'note'; p.textContent = t; N.appendChild(p); }
  }
}
