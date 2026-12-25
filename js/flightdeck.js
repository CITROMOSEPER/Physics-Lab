'use strict';
// A flight's instruments: three panels at the bottom (where it is going; the ball, the throttle and the ways to point; the stages), hidden and shown from the
// bar at the top; the small bar with the map and the pace; and the report at a flight's end. js/flight.js has the view itself.

/* The marks of the ball, also on the buttons: which way it goes, and where it came from. */
const DECK = {
  f: '<circle cx="12" cy="12" r="5"/><path d="M12 7V3M7 12H3M21 12h-4"/><circle cx="12" cy="12" r=".6"/>', b: '<circle cx="12" cy="12" r="5"/><path d="m8.6 8.6 6.8 6.8M15.4 8.600 8.6 15.4M12 7V3.500M7.700 14.500 4.500 16.500M16.300 14.500l3.200 2"/>',
  u: '<path d="M4 20h16M12 16V4M7.500 8.500 12 4l4.500 4.500"/>', l: '<path d="M4 20h16M4 11h15M14.500 6.500 19 11l-4.500 4.500"/>', '': '<circle cx="12" cy="12" r="8" stroke-dasharray="3.500 3.500"/>',
  o: '<circle cx="12" cy="17" r="3.500"/><path d="M12 10.500V3M8.500 6.500 12 3l3.500 3.500"/>', i: '<circle cx="12" cy="17.500" r="3"/><path d="M12 3v8M8.500 7.500 12 11l3.500-3.500"/>', skip: '<path d="m5 6 7 6-7 6zM12 6l7 6-7 6z"/>', slow: '<path d="m13 6-6 6 6 6M19 6l-6 6 6 6"/>', fast: '<path d="m5 6 6 6-6 6M11 6l6 6-6 6"/>',
};
const deckIcon = (k) => `<svg viewBox="0 0 24 24">${DECK[k]}</svg>`;
const PACES = [1, 2, 5, 10, 30, 60, 300, 1800, 3600, 21600, 86400, 5 * 86400, 30 * 86400, 180 * 86400, 1e8, 1e9];

Object.defineProperties(Flight.prototype, Object.getOwnPropertyDescriptors({
  buildHud() {
    const H = this.hud; if (!H) return; const turn = (v, k, t) => `<button class="ibtn" data-turn="${v}" title="${t}" aria-label="${t.replace(/ \(.*/, '')}">${ICONS[k]}</button>`;
    H.innerHTML = `<section class="glass fd fd-path"><div class="fd-rows"></div></section>
      <section class="glass fd fd-fly"><div class="fd-thr"><button class="fd-key" data-act="full" title="Full throttle (Z)">Full</button><div class="fslider vert" id="fh-thr" role="slider" tabindex="0" aria-label="Throttle" title="Throttle (W and S)"><div class="fslider-fill"></div></div><button class="fd-key" data-act="cut" title="Cut the engine (X)">Off</button><output></output></div>
        <div class="fd-mid"><div class="fd-top"><div><span>Height</span><b class="fd-h"></b></div><button class="fd-v" title="Speed over the ground, or in the orbit: press to change"><span></span><b></b></button></div><div class="fd-ball">${turn(1, 'rotl', 'Turn left (A)')}<canvas width="296" height="296" aria-hidden="true"></canvas>${turn(-1, 'rotate', 'Turn right (D)')}</div></div>
        <div class="fd-modes" role="radiogroup"></div></section>
      <section class="glass fd fd-stages"><div class="fd-list"></div><button class="pill-btn fh-stage" data-act="stage" title="Next stage (Space)"></button><button class="pill-btn quiet" data-act="over"></button></section>`;
    const $h = (s) => H.querySelector(s); this.dial = $h('.fd-ball canvas'); this.rows = $h('.fd-rows'); this.stages = $h('.fd-list'); this.modes = $h('.fd-modes'); this.top = [$h('.fd-h'), $h('.fd-v span'), $h('.fd-v b')];
    for (const b of H.querySelectorAll('[data-turn]')) { const go = (v) => { const e = this.el; if (e && this.mine) e.turnTo = v; }; b.addEventListener('pointerdown', (ev) => { ev.preventDefault(); try { b.setPointerCapture(ev.pointerId); } catch { /* ignore */ } go(+b.dataset.turn); }); for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(k, () => go(0)); }
    for (const b of H.querySelectorAll('[data-act]')) b.onclick = () => this.act(b.dataset.act);
    this.thrEl = $h('#fh-thr'); this.thrOut = $h('.fd-thr output'); this.app.slider(this.thrEl, { get: () => this.el?.veh?.thr || 0, set: (t) => this.gas(t), end: () => {} });
    $h('.fd-v').onclick = () => { const q = this.world_()?.q; if (!q) return; this.byGround = !this.ground(q); this.update(true); };
    this.rows.addEventListener('click', (ev) => { const b = ev.target.closest('[data-to]'); if (b) this.skipTo(b.dataset.to); });
    // the map, the pace, and what the view goes along with
    const C = (this.chip = document.createElement('div')); C.className = 'glass'; C.id = 'flight-chip'; C.hidden = true; C.innerHTML = `<div class="fc-row"><div class="seg" role="radiogroup" title="Between the flight and the map (M)"><button role="radio" data-view="flight">Flight</button><button role="radio" data-view="map">Map</button></div>
      <button class="ibtn" data-pace="-1" title="Slower (,)" aria-label="Slower">${deckIcon('slow')}</button><b class="fc-pace"></b><button class="ibtn" data-pace="1" title="Faster (.)" aria-label="Faster">${deckIcon('fast')}</button></div><span class="fh-watch" title="What the view goes along with ([ and ])"></span>`; H.after(C);
    for (const b of C.querySelectorAll('[data-view]')) b.onclick = () => { if ((b.dataset.view === 'flight') === this.on) return; if (this.el) this.act('map'); else { const id = this.target; if (id) { this.fade(); this.open(id); } } }; for (const b of C.querySelectorAll('[data-pace]')) b.onclick = () => this.pace(+b.dataset.pace);
    const R = (this.report = document.createElement('div')); R.className = 'glass'; R.id = 'flight-report'; R.hidden = true; H.after(R);
    const B = (this.btn = document.getElementById('btn-flight')); if (B) { B.innerHTML = ICONS.dash; B.onclick = () => this.toggleDeck(); }
  },
  toggleDeck(on = !this.deck) { this.app.settings.deck = on; this.app.saveSettings(); this.show(); },
  get deck() { return this.app.settings.deck !== false; },
  /** Is there a flight to show instruments of? */
  get live() { return !!(this.id && this.el && (this.on || !this.app.atStart)); },
  /** Which one the bar with the map and the flight is about: the one flown along with, else the one followed or chosen, else the first there is. */
  get target() {
    const S = this.app.scene; if (S.kind !== 'space' || !this.app.world) return null; if (this.id && this.el) return this.id; const L = S.components.filter((c) => this.can(c) && !this.app.world.els.get(c.id)?.gone), sel = this.app.editor?.sel; return (L.find((c) => c.id === S.settings.follow) || L.find((c) => sel?.has(c.id)) || L.find((c) => c.type === 'rocket') || L[0])?.id || null;
  },
  show() {
    const live = this.live, B = document.body; B.classList.toggle('flight', this.on); this.hud.hidden = !(live && this.deck); this.chip.hidden = !this.target; B.classList.toggle('flight-bar', !this.hud.hidden); B.classList.toggle('flight-live', live);
    if (this.btn) { this.btn.hidden = !live; this.btn.setAttribute('aria-pressed', String(this.deck)); } if (!live) this.report.hidden = true; if (this.hud.hidden) { this.fb = ''; document.documentElement.style.removeProperty('--flight-b'); }
    this.app.editor.dirty = true; this.names(); this.update(true); const k = [this.on, this.hud.hidden, live].join(); if (this.shownAs !== k) { this.shownAs = k; if (this.app.PANELS) this.app.layoutPanels(); }
  },
  world_() { const e = this.on ? this.seen : this.el, w = this.app.world; return e?.main ? { e, w, q: w.sight(e), o: w.orbit(e) } : null; },
  /** Is its speed told against the ground (low down), or as it goes in its orbit? */
  ground(q) { return this.byGround ?? (q.h < 0.02 * q.P.R || this.el.phase === 'pad'); },

  /* ---------- the pace ---------- */
  pace(d) {
    const app = this.app, S = app.scene.settings, r = S.rate, L = PACES, n = d > 0 ? L.find((x) => x > r * 1.01) ?? r : [...L].reverse().find((x) => x < r * 0.99) ?? r; this.until = null; this.was = null; this.setPace(n); if (!app.running && d > 0) app.setRunning(true); this.update(true);
    if (d > 0 && app.rateNow() < n * 0.99) app.toast('Launches, burns and landings run more slowly', null, null, 2500);
  },
  setPace(r) { const app = this.app; app.scene.settings.rate = r; app.meter = null; app.behind = false; app.updateSpeedTitle(); },
  /** On to the farthest or nearest point: fast, and more slowly as it comes near. */
  skipTo(k) {
    const s = this.world_(); if (!s) return; const t = this.when(s.o)[k]; if (!(t > 0)) return; const app = this.app; if (this.until) { this.halt_(); return; }
    this.until = { t: s.w.t + Math.max(0, t - 15), from: Math.min(app.scene.settings.rate, 10), id: s.e.id }; this.was = null; app.setRunning(true);
  },
  halt_() { const u = this.until; this.until = null; if (u) this.setPace(u.from); },
  keepPace() {
    const u = this.until; if (!u) return; const e = this.el, w = this.app.world, left = u.t - w.t; if (!e || e.down || e.phase === 'pad' || e.F > 0 || !this.app.running || left <= 0.5) { this.halt_(); return; }
    this.setPace(clamp(left / 0.8, 1, 1e8));
  },
  /** Seconds until it is at its farthest and its nearest point, and on the ground: { far, near, ground }. */
  when(o) {
    if (!o || !(o.e >= 0)) return {}; const up = o.x * (this.vel?.[0] ?? 0) + o.y * (this.vel?.[1] ?? 0); if (o.e >= 1 || !(o.a > 0)) return {}; const n = Math.sqrt(o.P.mu / o.a ** 3), E = this.anomaly(o, up), M = E - o.e * Math.sin(E), T = 2 * Math.PI, out = { far: ((Math.PI - M + T) % T) / n, near: ((T - M) % T) / n };
    if (o.near < o.P.R && o.far > o.P.R) { const G = T - Math.acos(clamp((1 - o.P.R / o.a) / o.e, -1, 1)); out.ground = Math.max(0, G - o.e * Math.sin(G) - M) / n; out.G = G; } out.E = E; out.n = n; out.M = M; return out;
  },
  /** Its eccentric anomaly, 0 … 2π. up: whether it is moving away. */
  anomaly(o, up) { const E = Math.acos(clamp((1 - o.r / o.a) / (o.e || 1e-12), -1, 1)); return up < 0 ? 2 * Math.PI - E : E; },

  /* ---------- the way ahead, in the view ---------- */
  /** The curve it is on. Low down it is shown as one on the ground sees it, who turns along: then it goes where the rocket is seen to go. */
  path(ctx, w, e, at) {
    const o = w.orbit(e), P = e.main; if (!o || e.phase === 'pad' || e.down || !(o.p > 0)) return; this.vel = [e.VX - P.VX, e.VY - P.VY]; const s = Math.sign(o.h) || 1, pts = [], low = o.near < P.R, spin = w.turnRate(P);
    let mark = [], drag = 0; const place = (r, f, t = 0) => { const a = o.w + s * f - spin * t * drag; return at(P.X + r * Math.cos(a), P.Y + r * Math.sin(a)); };
    if (o.e < 1) {
      const T = this.when(o), k = clamp(((o.far - P.R) / P.R - 0.03) / 0.09, 0, 1); drag = low ? 1 - k * k * (3 - 2 * k) : 0;
      const E0 = low ? T.E : 0, E1 = low ? T.G ?? T.E : 2 * Math.PI, N = 260, b = Math.sqrt(1 - o.e * o.e), one = (E) => { const c = Math.cos(E) - o.e, q = b * Math.sin(E); return place(o.a * (1 - o.e * Math.cos(E)), Math.atan2(q, c), low ? (E - o.e * Math.sin(E) - T.M) / T.n : 0); };
      for (let i = 0; i <= N; i++) pts.push(one(E0 + ((E1 - E0) * i) / N)); if (T.E <= Math.PI || !low) mark.push([one(Math.PI), o.far, '▲', T.far]); if (!low) mark.push([one(0), o.near, '▼', T.near]); else if (T.G) mark.push([one(T.G), P.R, '×', T.ground]);
    } else { const lim = Math.acos(-1 / o.e) * 0.98; for (let i = 0; i <= 260; i++) { const f = -lim + (i / 260) * 2 * lim, r = o.p / (1 + o.e * Math.cos(f)); if (r < P.R * 0.999 || r > P.soi * 1.5) { pts.push(null); continue; } pts.push(place(r, f)); } if (o.near > P.R) mark.push([place(o.near, 0), o.near, '▼']); }
    ctx.save(); ctx.lineJoin = 'round'; ctx.beginPath(); let on = false; for (const p of pts) { if (!p || Math.abs(p[0]) > 1e6 || Math.abs(p[1]) > 1e6) { on = false; continue; } if (on) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); on = true; }
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = '#59b4ff'; ctx.lineWidth = 2; ctx.stroke();
    for (const [[x, y], r, g, t] of mark) { if (!(r < P.soi * 1.5) || !Number.isFinite(x)) continue; const hit = g === '×'; ctx.beginPath(); if (hit) { ctx.moveTo(x - 5, y - 5); ctx.lineTo(x + 5, y + 5); ctx.moveTo(x + 5, y - 5); ctx.lineTo(x - 5, y + 5); ctx.strokeStyle = '#ff453a'; ctx.lineWidth = 2.5; ctx.stroke(); } else { ctx.arc(x, y, 4.5, 0, 7); ctx.fillStyle = '#59b4ff'; ctx.fill(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.stroke(); }
      this.label(ctx, [hit ? '' : `${g} ${this.long(r - P.R)}`, t > 0 ? this.clock(t) : ''].filter(Boolean).join(' · '), x, y + (g === '▲' ? -16 : 16)); }
    ctx.restore();
  },
  long: (m) => (m === Infinity ? '∞' : Math.abs(m) < 1e4 ? fmtQ(Math.round(m), 'm') : m < 1e10 ? fmtQ(m / 1000, 'km', 4) : fmtQ(m / 1.495978707e11, 'AU', 3)),
  speed: (x) => (Math.abs(x) < 1000 ? fmtQ(+x.toFixed(Math.abs(x) < 10 ? 1 : 0), 'm/s') : fmtQ(x / 1000, 'km/s')),
  clock: (t) => { if (!(t < 86400)) return longTime(t, 3); const s = Math.round(t), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, q = String(s % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${q}` : `${m}:${q}`; },

  /* ---------- the instruments ---------- */
  /** The ways to point; for a spacecraft without stages, the ways to push it. */
  names() {
    const e = this.el, host = this.modes; if (!host || !e) return; const kind = e.veh ? 'r' : 'c', L = e.veh ? { '': ['Free', 'Points freely'], f: ['Forward', 'Points forward'], b: ['Backward', 'Points backward'], u: ['Up', 'Points up'], l: ['Level', 'Points level'] } : { f: ['Forward', 'A small push forward'], b: ['Backward', 'A small push backward'], o: ['Outward', 'A small push outward'], i: ['Inward', 'A small push inward'] };
    if (host.dataset.kind !== kind) { host.dataset.kind = kind; host.innerHTML = Object.entries(L).map(([k, [t, say]]) => `<button data-hold="${k}" title="${say}">${deckIcon(k)}<span>${t}</span></button>`).join(''); for (const b of host.children) b.onclick = () => { const q = this.el, k = b.dataset.hold; if (!q) return; if (q.veh) { if (!this.mine) { this.act('free'); return; } q.hold = k; } else { this.app.world.kick(q, k, Math.hypot(q.VX - q.main.VX, q.VY - q.main.VY) * 0.01); this.app.editor.dirty = true; } this.names(); this.update(true); }; }
    if (e.veh) for (const b of host.children) b.classList.toggle('on', b.dataset.hold === e.hold && this.mine);
  },
  /** The rocket and what has dropped off it: which one to go along with. */
  choose() {
    const host = this.chip.querySelector('.fh-watch'), L = this.on ? this.pieces() : [], key = L.length > 1 ? L.map((o) => o.id).join() : ''; if (this.choice !== key) { this.choice = key; host.replaceChildren(...(key ? [this.app.dropdown(L.map((o) => ({ value: o.id, label: this.called(o) })), this.seen.id, (v) => this.look(v))] : [])); this.shownPiece = this.seen?.id; }
    else if (key && this.shownPiece !== this.seen.id) { this.shownPiece = this.seen.id; host.firstChild.setValue(this.seen.id); }
  },
  /** The small bar: where it is, and what it says. */
  bar() {
    const app = this.app; const C = this.chip, lay = app.lay || { top: 70, right: 0 }; // (in the row of the bars at the top, between them, if it fits there; else beneath them at the right)
    const box = (id) => document.getElementById(id).getBoundingClientRect(), V = box('bar-view'), M = box('bar-sim'), F = box('bar-file'), left = M.width && M.top < V.bottom && M.bottom > V.top && M.right < V.left ? M.right : F.right, w = C.firstElementChild.offsetWidth + 10, row = V.left - left >= w + 16; C.classList.toggle('row', row);
    if (row) { C.style.top = `${Math.round(V.top)}px`; C.style.height = `${Math.round(V.height)}px`; C.style.right = `${Math.round(innerWidth - V.left + (V.left - left - w) / 2)}px`; } else { C.style.height = ''; C.style.top = `${Math.round(lay.top + (document.getElementById('view-chip')?.offsetParent && innerWidth < 760 ? 52 : 0))}px`; C.style.right = `${Math.round(Math.max(12, lay.right))}px`; const B = document.getElementById('sel-bar'), q = !this.on && B?.classList.contains('on') && box('sel-bar'); if (q && q.right > innerWidth - Math.max(12, lay.right) - w - 8 && q.bottom > parseFloat(C.style.top)) C.style.top = `${Math.round(q.bottom + 8)}px`; } /* (not over the bar of what is selected) */ for (const b of C.querySelectorAll('[data-view]')) b.setAttribute('aria-checked', String((b.dataset.view === 'flight') === this.on)); { const p = C.querySelector('.fc-pace'), t = app.rateText(app.rateNow()); if (p.textContent !== t) p.textContent = t; } C.classList.toggle('skip', !!this.until); this.choose(); if (!this.report.hidden) { this.report.style.top = `${Math.round(row ? lay.top + (this.choice ? 46 : 0) : C.getBoundingClientRect().bottom + 8)}px`; this.report.style.right = `${Math.round(Math.max(12, lay.right))}px`; }
  },
  /** Brings it all up to date (some eight times a second). */
  update() {
    const app = this.app, s = this.live && this.world_(); this.chip.hidden = !this.target; if (!this.chip.hidden) this.bar(); if (!s) { if (this.hud && !this.el) this.hud.hidden = true; return; } const { e, w, q, o } = s, set = (d, t) => { if (d.dataset.v !== t) { d.dataset.v = t; d.textContent = t; } }, me = this.el, v = e.veh, still = e.phase === 'pad' || !!e.down; this.vel = [q.vx, q.vy]; this.keepPace(); this.note(me, w);
    if (this.hud.hidden) return;
    const sc = app.settings.scope ? document.getElementById('scope')?.getBoundingClientRect() : null; this.hud.style.bottom = `${sc && sc.top < innerHeight && sc.width ? Math.round(innerHeight - sc.top + 10) : 12}px`; const box = this.hud.getBoundingClientRect(), fb = `${Math.round(innerHeight - box.top + 10)}px`; if (this.fb !== fb) { this.fb = fb; document.documentElement.style.setProperty('--flight-b', fb); app.layoutPanels?.(); }
    this.hud.classList.toggle('auto', !!v && !this.mine); this.hud.classList.toggle('craft', !me.veh);
    // where it is going
    const T = still ? {} : this.when(o), g0 = 9.80665, flat = Math.hypot(q.vx, q.vy) ? Math.abs(this.ground(q) ? q.ux * q.gy - q.uy * q.gx : q.vt) : 0, S = v && Rocketry.now(v), L = v && Rocketry.phases(v)[0], F = v ? e.F || (L && L.stage === v.i ? L.Fs + (L.F - L.Fs) * (1 - q.pr) : 0) : 0;
    const rows = [['far', '▲', 'Highest point', still ? '—' : this.long(o.far - q.P.R), T.far], ['near', '▼', 'Lowest point', still ? '—' : o.near < q.P.R ? 'in the ground' : this.long(o.near - q.P.R), o.near < q.P.R ? undefined : T.near], ['', '↕', 'Climbs with', this.speed(still ? 0 : q.vr)], ['', '↔', 'Sideways', this.speed(still ? 0 : flat)],
      ...(v ? [['', '⇑', 'Thrust to weight', F ? (F / Rocketry.mass(v) / q.g).toFixed(2) : '—'], ['', '⊙', 'Feels', `${((still ? q.g : e.felt || 0) / g0).toFixed(1)} g`]] : [['', '↻', 'Period', o.T < Infinity ? longTime(o.T, 3) : '—'], ['', 'Δ', 'Speed change used', this.speed(e.dv || 0)]])];
    if (this.rowsFor !== rows.map((r) => r[2]).join()) { this.rowsFor = rows.map((r) => r[2]).join(); this.rows.innerHTML = rows.map(([k, g, t]) => `<div${k ? ` class="k" data-k="${k}"` : ''}><i>${g}</i><span>${t}</span><b></b>${k ? `<button data-to="${k}" title="On to there, quickly"><em></em>${deckIcon('skip')}</button>` : ''}</div>`).join(''); }
    rows.forEach(([k, , , t, when], i) => { const d = this.rows.children[i]; set(d.querySelector('b'), t); if (k) { const b = d.lastChild; b.hidden = !(when > 0); if (when > 0) set(b.firstChild, this.clock(when)); } }); this.rows.classList.toggle('hot', (e.hot || 0) > 1);
    // how it flies
    const gr = this.ground(q); set(this.top[0], this.long(Math.max(0, q.h))); set(this.top[1], gr ? 'Speed over ground' : 'Speed in orbit'); set(this.top[2], this.speed(gr ? q.gv : Math.hypot(q.vx, q.vy))); this.drawBall(e, q, gr); if (!v) return;
    this.thrEl.style.setProperty('--t', v.thr || 0); set(this.thrOut, `${Math.round((v.thr || 0) * 100)}%`); if (this.held !== e.hold + this.mine) { this.held = e.hold + this.mine; this.names(); }
    // its stages: the one that burns at the bottom
    const dv = {}; for (const p of Rocketry.phases(v)) dv[p.stage] = (dv[p.stage] || 0) + p.dv; const st = v.st.slice(v.i, v.i + 4).map((x, k) => ({ x, n: v.i + k, f: x.cap ? x.fuel / x.cap : null, b: x.boost ? x.boost.fuel / x.boost.cap : null })).reverse(), key = [e.id, me.p.color, ...st.map((x) => `${x.n}${x.f === null ? '-' : Math.round(x.f * 50)}${x.x.shell ? 's' : ''}${x.b === null ? '' : 'b' + Math.round(x.b * 50)}`)].join();
    if (this.stKey !== key) { this.stKey = key; const same = st.map((x) => x.n + (x.b === null ? '' : 'b') + x.x.len.toFixed(2) + x.x.items.length + (x.x.shell ? 's' : '')).join() + e.id + me.p.color; if (this.stSame !== same) { this.stSame = same; this.stages.innerHTML = st.map((x) => `<div class="fd-st${x.n === v.i ? ' on' : ''}"><canvas width="68" height="68"></canvas><div><span><i>${x.n + 1}</i><b></b></span><u${x.f === null ? ' hidden' : ''}></u><u class="b"${x.b === null ? ' hidden' : ''}></u></div></div>`).join(''); st.forEach((x, i) => this.portrait(this.stages.children[i].firstChild, x.x)); }
      st.forEach((x, i) => { const d = this.stages.children[i], [a, b] = d.querySelectorAll('u'); a.style.setProperty('--f', x.f ?? 0); b.style.setProperty('--f', x.b ?? 0); a.classList.toggle('low', x.f < 0.15); set(d.querySelector('b'), dv[x.n] > 0 ? this.speed(dv[x.n]) : x.x.chute ? 'Parachute' : ''); }); }
    const next = e !== me ? '—' : e.down ? 'Lost' : !S ? '—' : !S.lit && S.Fv > 0 ? (e.phase === 'pad' ? 'Launch' : 'Light the engine') : S.boost ? 'Drop the boosters' : v.i < v.st.length - 1 ? 'Separate the stage' : S.chute && !v.armed ? 'Parachute' : v.armed && !v.open ? 'Parachute is ready' : '—', B = this.hud.querySelector('.fh-stage'); set(B, next); B.disabled = ['Lost', '—', 'Parachute is ready'].includes(next); B.classList.toggle('due', !B.disabled && this.mine && S.cap > 0 && S.lit && Rocketry.usable(v, S) <= 0);
    const O = this.hud.querySelector('[data-act="over"]'); O.disabled = !!me.down; set(O, this.mine ? (e.phase === 'pad' && !e.landed ? 'Let it fly itself' : 'Let it land itself') : 'Take over');
  },
  portrait(cv, s) { const c = cv.getContext('2d'), v = { st: [s], i: 0, thr: 0, open: 0, alone: true }, L = Math.max(1, s.len), W = Rocketry.widest(v) * (s.legs ? 1.5 : s.fins ? 1.4 : 1), k = Math.min(60 / Math.max(L, s.boost ? s.boost.one : 0), 60 / W); c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 68, 68); c.translate(34, 34 + (L * k) / 2); c.scale(k, -k); Rocketry.drawStage(c, s, { px: 1.6 / k, color: TINTS[this.el.p.color] || '#ff9500', thr: 0, legs: false, chute: 0 }); },
  /** The ball: the horizon, how steep its nose points, which way it goes (and where from), and which way it is told to point. */
  drawBall(e, q, gr) {
    const c = this.dial.getContext('2d'), R = 148, r = 126, dark = document.documentElement.dataset.theme === 'dark', up = Math.atan2(q.uy, q.ux), th = (this.on ? e.shown : undefined) ?? this.heading(e), at = (a, l) => [Math.sin(up - a) * l, -Math.cos(up - a) * l]; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 296, 296); c.translate(R, R); c.lineCap = 'round';
    c.beginPath(); c.arc(0, 0, r + 12, 0, 7); c.fillStyle = dark ? '#3a3f4b' : '#c9ced6'; c.fill(); c.save(); c.beginPath(); c.arc(0, 0, r, 0, 7); c.clip(); let g = c.createLinearGradient(0, -r, 0, 0); g.addColorStop(0, '#1b4f9c'); g.addColorStop(1, '#79b6f2'); c.fillStyle = g; c.fillRect(-R, -R, 2 * R, R); g = c.createLinearGradient(0, 0, 0, r); g.addColorStop(0, '#b98a55'); g.addColorStop(1, '#5b3d22'); c.fillStyle = g; c.fillRect(-R, 0, 2 * R, R); c.fillStyle = '#ffffff'; c.fillRect(-R, -1.5, 2 * R, 3); g = c.createRadialGradient(-40, -50, 20, 0, 0, r); g.addColorStop(0, 'rgba(255,255,255,0.22)'); g.addColorStop(0.6, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,0.35)'); c.fillStyle = g; c.fillRect(-R, -R, 2 * R, 2 * R); c.restore();
    c.font = `600 17px ${FONT}`; c.textAlign = 'center'; c.textBaseline = 'middle'; for (let i = 0; i < 36; i++) { const a = (i * Math.PI) / 18, big = i % 3 === 0, s = Math.sin(a), k = -Math.cos(a); c.beginPath(); c.moveTo(s * r, k * r); c.lineTo(s * (r - (big ? 13 : 7)), k * (r - (big ? 13 : 7))); c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = big ? 3 : 2; c.stroke(); const deg = 90 - Math.abs(i > 18 ? 36 - i : i) * 10; if (big && deg > 0 && deg < 90) { c.fillStyle = 'rgba(255,255,255,0.9)'; c.fillText(String(deg), s * (r - 28), k * (r - 28)); } }
    const glyph = (a, col, back) => { const [x, y] = at(a, r - 34); c.save(); c.translate(x, y); c.strokeStyle = 'rgba(0,0,0,0.45)'; for (let k = 0; k < 2; k++) { c.lineWidth = k ? 4 : 7; if (k) c.strokeStyle = col; c.beginPath(); c.arc(0, 0, 11, 0, 7); if (back) { c.moveTo(-7, -7); c.lineTo(7, 7); c.moveTo(7, -7); c.lineTo(-7, 7); } c.moveTo(0, -11); c.lineTo(0, -20); c.moveTo(-11, 0); c.lineTo(-20, 0); c.moveTo(11, 0); c.lineTo(20, 0); c.stroke(); } if (!back) { c.beginPath(); c.arc(0, 0, 2.5, 0, 7); c.fillStyle = col; c.fill(); } c.restore(); }, gx = gr ? q.gx : q.vx, gy = gr ? q.gy : q.vy; if (Math.hypot(gx, gy) > 1) { const a = Math.atan2(gy, gx); glyph(a + Math.PI, '#d8c530', true); glyph(a, '#d5ec3c'); }
    if (e.veh && (e.aim ?? null) !== null) { const [x, y] = at(e.aim, r + 6); c.beginPath(); c.arc(x, y, 7, 0, 7); c.fillStyle = '#0a84ff'; c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); }
    c.save(); c.rotate(up - th); c.beginPath(); c.moveTo(0, -62); c.quadraticCurveTo(17, -36, 14, 36); c.lineTo(24, 54); c.lineTo(-24, 54); c.lineTo(-14, 36); c.quadraticCurveTo(-17, -36, 0, -62); c.closePath(); c.fillStyle = '#ffffff'; c.fill(); c.strokeStyle = '#ff7a00'; c.lineWidth = 5; c.stroke(); c.setLineDash([2, 9]); c.beginPath(); c.moveTo(0, -72); c.lineTo(0, -r); c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 3; c.stroke(); c.setLineDash([]); if (e.veh?.thr > 0 && e.F) { c.beginPath(); c.moveTo(-11, 57); c.lineTo(0, 60 + 42 * e.veh.thr); c.lineTo(11, 57); c.fillStyle = '#ffb000'; c.fill(); } c.restore();
    const deg = Math.round(90 - Math.abs(Math.atan2(Math.sin(th - up), Math.cos(th - up))) * 57.29578), t = `${deg}°`; c.font = `700 24px ${FONT}`; const m = c.measureText(t).width / 2 + 12; c.beginPath(); c.roundRect(-m, 74, 2 * m, 34, 12); c.fillStyle = 'rgba(0,0,0,0.6)'; c.fill(); c.fillStyle = '#ffffff'; c.fillText(t, 0, 92);
  },
  /** Which way it points: a spacecraft without stages, where it goes. */
  heading(e) { if (e.th !== undefined) return e.th; const P = e.main, dx = e.X - P.X, dy = e.Y - P.Y, vx = e.VX - P.VX, vy = e.VY - P.VY, [x, y] = e.burn ? this.app.world.wayOf(e.burn.d, dx, dy, vx, vy) : [vx, vy]; return Math.atan2(y, x) || 0; },

  /* ---------- what is remembered of a flight ---------- */
  note(e, w) {
    if (!e?.veh) return; let N = this.log; if (!N || N.id !== e.id || w.t < N.t) { N = this.log = { id: e.id, t: w.t, h: 0, v: 0, g: 0, at: w.happened?.[w.happened.length - 1] || null, off: null, orbit: e.phase === 'orbit' }; if (!this.report.hidden) this.report.hidden = true; } N.t = w.t; const q = e.see;
    if (e.phase !== 'pad' && !e.down && q) { N.off ??= w.t; N.h = Math.max(N.h, q.h); N.v = Math.max(N.v, q.gv); N.g = Math.max(N.g, (e.felt || 0) / 9.80665); }
    const H = w.happened || [], i = N.at ? H.lastIndexOf(N.at) : -1; for (const x of H.slice(i + 1)) { N.at = x; if (x.id !== e.id) continue; if (x.what === 'land' && N.off !== null) this.tellEnd(e, N, 'land'); else if (x.what === 'crash' || x.what === 'burn') this.tellEnd(e, N, x.what); else if (x.what === 'drop') this.puff = performance.now(); else if (x.what === 'off') { N.off = w.t; N.h = N.v = N.g = 0; this.report.hidden = true; } }
    if (!N.orbit && e.main && e.phase !== 'pad' && !e.down && !(e.F > 0)) { const o = w.orbit(e), P = e.main, air = P.R + (P.rho ? 12 * P.H : 3e3); if (o && o.near > air && o.e < 1) { N.orbit = true; this.app.toast(`In orbit: ${this.long(o.near - P.R)} to ${this.long(o.far - P.R)} high`, null, null, 5000); } }
  },
  tellEnd(e, N, how) {
    const R = this.report, on = how === 'land' ? e.pad?.on : e.boom?.on, body = on ? this.app.world.said(on.c) : '', rows = [['Flight time', this.clock(Math.max(0, N.t - (N.off ?? N.t)))], ['Highest', this.long(N.h)], ['Fastest', this.speed(N.v)], ['Most felt', `${N.g.toFixed(1)} g`], ['Touchdown at', how === 'burn' ? '—' : this.speed(how === 'land' ? e.touch || 0 : e.hit || 0)]];
    R.innerHTML = `<button class="ibtn" data-r="close" aria-label="Close">${ICONS.close}</button><h3 class="${how}"></h3><p data-l10n="off"></p><dl>${rows.map(([a, b]) => `<div><dt>${a}</dt><dd>${escapeHtml(b)}</dd></div>`).join('')}</dl><div class="fr-row"><button class="pill-btn go" data-r="again">${e.p.start === 'ground' ? 'Back to the launch' : 'Back to the start'}</button><button class="pill-btn quiet" data-r="build">Build it…</button></div>`; R.querySelector('h3').textContent = how === 'land' ? 'Landed' : how === 'burn' ? 'Burned up in the air' : 'Lost'; R.querySelector('p').textContent = [e.c.name, body].filter(Boolean).join(' · ');
    R.querySelector('[data-r="close"]').onclick = () => { R.hidden = true; }; R.querySelector('[data-r="again"]').onclick = () => { R.hidden = true; const id = this.id, on_ = this.on; this.app.resetSim(); if (on_) this.open(id); }; R.querySelector('[data-r="build"]').onclick = () => { R.hidden = true; this.workshop(this.app.scene.components.find((c) => c.id === this.id)); }; clearTimeout(this.reportT); this.reportT = setTimeout(() => { if (this.live && this.log === N) { R.hidden = false; this.update(true); } }, how === 'land' ? 700 : 1500);
  },
}));
