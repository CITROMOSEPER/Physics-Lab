'use strict';
// The time that has passed in a scene with rockets, as something one can go back in and save. While it runs, marks are kept: at every launch, when something happens
// (in orbit, docked, landed, separated), and one every few seconds. A mark is the whole state (SpaceWorld.save in js/space.js) and the rockets as they were built then.
// The window for going back is made here too. All of it is part of App.

const TimeMixin = {
  /** A scene with rockets that has begun: going back to its start would cost something. */
  get game() { return this.scene.kind === 'space' && this.scene.components.some((c) => c.type === 'rocket'); },
  get underway() { return this.game && this.world?.t > 0; },
  get flights() { return this.scene.components.filter((c) => c.type === 'rocket'); },

  /* ---------- marks ---------- */
  mark(kind, more = {}) {
    const w = this.world; if (!this.game || !w?.save) return null; const m = { t: w.t, kind, ...more, s: JSON.stringify(w.save()), c: JSON.stringify(this.flights.map((c) => this.plain('c', c))), at: performance.now() }, L = (this.past ||= []);
    if (kind === 'launch') { const i = L.findIndex((q) => q.kind === 'launch' && q.id === m.id && m.t - q.t < 2); if (i >= 0) return L[i]; } L.push(m); L.sort((a, b) => a.t - b.t);
    // (of the ones made every few seconds, fewer and fewer the older they are)
    const T = L.filter((q) => q.kind === 'tick'); if (T.length > 48) { const out = new Set(T.slice(0, 32).filter((_, i) => i % 2)); this.past = L.filter((q) => !out.has(q)); } const E = this.past.filter((q) => q.kind !== 'tick'); if (E.length > 80) { const out = new Set(E.filter((q) => q.kind === 'event').slice(0, 20)); this.past = this.past.filter((q) => !out.has(q)); } return m;
  },
  /** Called after each stretch of time: has something happened? */
  keepTime() {
    const w = this.world; if (!this.game || !w?.save) return; const now = performance.now(), H = w.happened || [], i = this.heard ? H.lastIndexOf(this.heard) : -1;
    for (const h of H.slice(i + 1)) { this.heard = h; const e = w.one(h.id) || w.one_?.(h.id); if (['orbit', 'dock', 'land', 'drop'].includes(h.what) && (e?.veh?.ctrl || h.what === 'dock')) { const last = [...(this.past || [])].reverse().find((q) => q.kind === 'event'); if (!(last && last.what === h.what && last.id === h.id && w.t - last.t < 20)) this.mark('event', { id: h.id, what: h.what, n: this.nameOf(e) }); } else if (['crash', 'burn'].includes(h.what) && e?.c.type === 'rocket') this.wreck = { t: h.t, at: now, n: this.nameOf(e) }; }
    if (now - (this.tickAt || 0) > 4000 && w.t > 0) { this.tickAt = now; this.mark('tick'); } if (now - (this.gameSaved || 0) > 12000) { this.gameSaved = now; if (this.unsaved) this.autosave(); else this.changed(), this.autosave(); }
  },
  nameOf(e) { return !e ? '' : e.c?.name || (this.flight ? this.flight.called(e) : e.id); },
  /** The rockets that weren't there yet at a time. */
  later(t) { return this.flights.filter((c) => c.props.born > t + 1e-6); },

  /* ---------- going back ---------- */
  /** To a mark, and on from there to a time. */
  goTo(m, until = m.t) {
    const f = this.flight, on = f?.on, z = f?.want, id = f?.home, scene = this.scene; let kept; try { kept = JSON.parse(m.c).map((o) => this.accept('c', o)).filter(Boolean); } catch { return false; } const R = new Map(kept.map((c) => [c.id, c])), T = Math.max(m.t, until), past = this.past || [];
    scene.components = [...scene.components.filter((c) => c.type !== 'rocket' || R.has(c.id)).map((c) => R.get(c.id) || c), ...kept.filter((c) => !scene.components.some((o) => o.id === c.id))]; this.clearRun(); this.recompile(); const w = this.world; let ok = false; try { ok = w.restore(JSON.parse(m.s)); } catch (e) { console.warn('going back', e); } if (!ok) return false;
    const t0 = performance.now(); w.paced = false; const had = w.budget; w.budget = 60; while (w.t < T - 1e-6 && performance.now() - t0 < 2500) if (!(w.advance(T - w.t) > 0)) break; w.budget = had;
    this.past = past.filter((q) => q.t <= w.t + 1e-6); this.heard = w.happened?.[w.happened.length - 1] || null; this.wreck = null; this.afterJump(); if (f) { let e = id && w.one(id); if (!e) e = w.one(this.flights[this.flights.length - 1]?.id); if (on && e) { f.open(e.id); if (z) f.want = f.z = z; } else f.check(); } return true;
  },
  clearRun() { this.setRunning(false); this.net = null; this.stepAcc = 0; this.meter = null; this.trails.clear(); this.scope.clear(); },
  afterJump() { this.snap = this.snapMap(); this.editor.sel = new Set([...this.editor.sel].filter((id) => this.scene.components.some((c) => c.id === id))); document.body.classList.toggle('moving', !this.atStart); this.renderErrors(); this.refreshInspector(true); this.updateSelBar(); this.updateLive?.(); this.changed(); Live.changed(); this.autosave(); this.editor.dirty = true; },
  /** To the start, as it was built. What was launched later goes. */
  toStart() {
    const back = this.underway && this.world.t > 20 ? { ...this.mark('tick'), past: this.past } : null, gone = new Set(this.flights.filter((c) => c.props.born > 0)), f = this.flight, on = f?.on, id = gone.has(f?.part) ? null : f?.home; if (gone.size) this.scene.components = this.scene.components.filter((c) => !gone.has(c)); this.resetSim(); if (gone.size) this.afterJump(); if (on) { const c = id || this.flights[0]?.id; if (c) f.open(c); }
    if (back) this.toast('Back at the start', 'Undo', () => { this.past = back.past; this.goTo(back); }, 9000);
  },
  /** The button for the start: with rockets on their way it asks where to. */
  askReset() { if (!this.underway) { this.resetSim(); return; } this.renderRewind(); this.openSheet('#rewind'); },

  /* ---------- the window ---------- */
  renderRewind() {
    const $q = (s) => document.querySelector('#rewind ' + s), w = this.world, now = w.t, L = this.past || [], f = this.flight, long = (t) => f.clock(t), T = (s) => (WB.l10n ? WB.l10n.t(s) : s), list = $q('#rw-list'), words = { orbit: 'In orbit', dock: 'Docked', land: 'Landed', drop: 'Separated' };
    const names = (t) => this.later(t).map((c) => c.name).join(', '), launch = [...L].reverse().find((q) => q.kind === 'launch'), event = [...L].reverse().find((q) => q.kind === 'event' && now - q.t > 1), wreck = this.wreck, before = wreck && [...L].reverse().find((q) => q.t < wreck.t && (q.at === undefined || q.at < wreck.at - 2500)); list.innerHTML = '';
    const row = (icon, label, say, t, go) => { const b = document.createElement('button'); b.className = 'mi rw'; b.innerHTML = `${icon}<span><b></b><small></small><small class="rw-warn"></small></span>`; const [n, s, x] = b.querySelectorAll('b, small'); n.textContent = T(label); s.textContent = say; const gone = names(t); if (gone) x.textContent = T('Deleted, because launched later: {0}').replace('{0}', gone); else x.remove(); for (const q of [n, s, x]) q.dataset.l10n = 'off'; b.onclick = () => { this.closeSheet('#rewind'); go(); }; list.appendChild(b); };
    const ago = (t) => T('{0} ago').replace('{0}', long(now - t)); if (before) row('<svg viewBox="0 0 24 24"><path d="M12 4 21 19.500H3z"/><path d="M12 10v4.500M12 17v.2"/></svg>', 'To just before the accident', `${wreck.n} · ${ago(before.t)}`, before.t, () => this.goTo(before));
    if (launch) row('<svg viewBox="0 0 24 24"><path d="M12 3c3 2.500 4 6 4 9v4H8v-4c0-3 1-6.500 4-9zM8 13l-3 3v3l3-2M16 13l3 3v3l-3-2M12 19v2"/></svg>', 'To the last launch', `${launch.n || ''} · ${ago(launch.t)}`, launch.t, () => this.goTo(launch)); if (event) row('<svg viewBox="0 0 24 24"><path d="M6 21V4M6 5h11l-2.500 3.500L17 12H6"/></svg>', 'To the last event', `${T(words[event.what] || '')}: ${event.n || ''} · ${ago(event.t)}`, event.t, () => this.goTo(event)); row(ICONS.reset, 'To the very start', T('Everything as it was built'), 0, () => this.toStart());
    // the line of time, with what happened on it
    const track = $q('#rw-track'), out = $q('#rw-time'), warn = $q('#rw-warn'), first = Math.min(...L.map((q) => q.t), now); this.rwAt = Math.max(0, (event || launch)?.t ?? now * 0.5); track.querySelectorAll('i').forEach((i) => i.remove());
    for (const q of L) if (q.kind !== 'tick') { const i = document.createElement('i'); i.className = q.kind; i.style.left = `${(100 * q.t) / now}%`; i.title = `${q.kind === 'launch' ? T('Launch') : T(words[q.what] || '')}: ${q.n || ''}`; track.appendChild(i); }
    const show = () => { track.style.setProperty('--t', (this.rwAt / now).toFixed(4)); out.value = long(this.rwAt); const gone = names(this.rwAt); warn.textContent = gone ? T('Deleted, because launched later: {0}').replace('{0}', gone) : ''; }; if (!track.dataset.on) { track.dataset.on = '1'; this.slider(track, { get: () => this.rwAt / Math.max(1e-9, this.world.t), set: (t) => { const n = this.world.t; let v = t * n; for (const q of this.past || []) if (q.kind !== 'tick' && Math.abs(q.t - v) < n * 0.012) v = q.t; this.rwAt = v; this.rwShow(); }, end: () => {} }); out.addEventListener('change', () => { const v = this.readTime(out.value); if (v !== null) this.rwAt = clamp(v, 0, this.world.t); this.rwShow(); }); }
    this.rwShow = show; show(); void first; $q('#rw-go').onclick = () => { this.closeSheet('#rewind'); const m = [...(this.past || [])].reverse().find((q) => q.t <= this.rwAt + 1e-6); if (this.rwAt < 1e-6 || (!m && this.later(0).length === 0 && this.rwAt < 1)) this.toStart(); else if (m) this.goTo(m, this.rwAt); else { const t = this.rwAt; this.toStart(); const w2 = this.world, t0 = performance.now(); w2.paced = false; while (w2.t < t && performance.now() - t0 < 2500) if (!(w2.advance(t - w2.t) > 0)) break; this.updateLive?.(); this.editor.dirty = true; } };
  },
  /** "1:23:45", "5 min", "2 d 3 h" … -> seconds, or null. */
  readTime(s) {
    const x = String(s).trim().toLowerCase(); if (/^\d+(:\d{1,2}){1,2}([.,]\d+)?$/.test(x)) return x.replace(',', '.').split(':').reduce((a, b) => a * 60 + +b, 0); let sum = 0, any = false; for (const m of x.matchAll(/([\d.,]+)\s*([^\d\s.,]*)/g)) { const v = parseFloat(m[1].replace(',', '.')); if (!Number.isFinite(v)) return null; const u = m[2], k = !u || /^(s|mp|с)/.test(u) ? 1 : /^(min|m|perc|dk|мин|хв)/.test(u) ? 60 : /^(h|ó|st|std|sa|ч|год|時|小时)/.test(u) ? 3600 : /^(d|t|n|j|g|д|日|天)/.test(u) ? 86400 : 1; sum += v * k; any = true; } return any ? sum : null;
  },

  /* ---------- in the file ---------- */
  /** What a file gets of it: where all is now, the marks to go back to, and what one was looking at. */
  gameFile() {
    const w = this.world; if (!(w?.t > 0) || !this.lab?.saves || !w.save) return {}; const L = (this.past || []).map(({ at, ...q }) => { void at; return q; }), mine = [...L.filter((q) => q.kind === 'launch').slice(-10), ...L.filter((q) => q.kind === 'event').slice(-10), ...L.filter((q) => q.kind === 'tick').filter((_, i, A) => (A.length - 1 - i) % 4 === 0).slice(-8)].sort((a, b) => a.t - b.t); return { state: JSON.stringify(w.save(true)), ...(this.game && mine.length ? { past: mine } : {}), ...(this.flight?.id ? { flight: { id: this.flight.id, on: this.flight.on } } : {}) };
  },
  /** Goes on where a file left off. */
  takeUp(data, quiet) {
    this.past = []; this.heard = null; this.wreck = null; this.tickAt = this.gameSaved = performance.now(); if (typeof data.state !== 'string' || !this.lab?.saves || !this.world?.restore) return; let ok = false; try { ok = this.world.restore(JSON.parse(data.state)); } catch (e) { console.warn('the saved state', e); } if (!ok) { this.net = null; this.recompile(); return; }
    this.past = (Array.isArray(data.past) ? data.past : []).filter((q) => q && ['launch', 'event', 'tick'].includes(q.kind) && Number.isFinite(q.t) && q.t >= 0 && typeof q.s === 'string' && typeof q.c === 'string').slice(0, 60).map((q) => ({ t: q.t, kind: q.kind, s: q.s, c: q.c, ...(typeof q.id === 'string' ? { id: q.id.slice(0, 64) } : {}), ...(typeof q.n === 'string' ? { n: q.n.slice(0, 60) } : {}), ...(['orbit', 'dock', 'land', 'drop'].includes(q.what) ? { what: q.what } : {}) })).sort((a, b) => a.t - b.t);
    document.body.classList.toggle('moving', !this.atStart); const f = data.flight; if (f && typeof f.id === 'string' && this.flight) { if (f.on) this.flight.open(f.id); else { this.flight.id = f.id; this.flight.check(); } this.flight.log = null; } if (!quiet) this.toast('It goes on where it was saved', null, null, 3500);
  },
};
