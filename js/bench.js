'use strict';
// Measurements (optics): a table of readings, as in a student lab. Each column is a value of a part that can be set, or one it shows.
// A row is written down by hand, or many by a sweep: one value goes from here to there, and everything is worked out anew each time.
// Under it the curve, and the straight line that fits it best. It is a part of the scene (settings.table), so it is saved and undone.

/** Whatever a file says a table is → a valid one, or null. */
function validTable(t) {
  if (!t || typeof t !== 'object' || !Array.isArray(t.cols)) return null;
  const cols = t.cols.filter((c) => c && typeof c.id === 'string' && c.id.length <= 64 && typeof c.k === 'string' && c.k.length <= 12).slice(0, 8).map((c) => ({ id: c.id, k: c.k, ...(c.m ? { m: 1 } : {}) }));
  if (!cols.length) return null;
  const rows = (Array.isArray(t.rows) ? t.rows : []).filter(Array.isArray).slice(0, 400).map((r) => cols.map((_, i) => (Number.isFinite(r[i]) ? r[i] : null)));
  const w = t.sweep, sweep = w && Number.isInteger(w.i) && [w.a, w.b].every(Number.isFinite) ? { i: clamp(w.i, 0, 7), a: w.a, b: w.b, n: clamp(Math.round(w.n) || 11, 2, 200) } : null;
  return { cols, rows, ...(t.fit ? { fit: 1 } : {}), ...(sweep ? { sweep } : {}) };
}

class Bench {
  constructor(app) {
    this.app = app; this.busy = 0;
    const $$ = (s) => document.querySelector(s);
    $$('#bn-add').onclick = () => this.write();
    $$('#bn-clear').onclick = () => this.change((t) => { t.rows = []; });
    $$('#bn-go').onclick = () => (this.busy ? (this.busy = 0) : this.sweep());
    $$('#bn-csv').onclick = () => this.csv();
    $$('#bn-fit').onclick = () => this.change((t) => { if (t.fit) delete t.fit; else t.fit = 1; });
    const cv = $$('#bn-canvas');
    cv.addEventListener('pointermove', (e) => { this.at = e.clientX - cv.getBoundingClientRect().left; this.draw(); });
    cv.addEventListener('pointerleave', () => { this.at = null; this.draw(); });
    new ResizeObserver(() => this.draw()).observe(cv);
  }
  get open() { return document.querySelector('#bench').classList.contains('open'); }
  get table() { return this.app.scene.settings.table || { cols: [], rows: [] }; }
  t(s) { return WB.l10n ? WB.l10n.t(s) : s; }
  change(fn) { const t = structuredClone(this.table); fn(t); this.app.scene.settings.table = validTable(t) || undefined; this.app.commit(); this.render(); }
  part(id) { return this.app.scene.components.find((c) => c.id === id); }
  def(col) { const c = this.part(col.id); return c ? (col.m ? TYPES[c.type].measures : TYPES[c.type].props)?.find((p) => p.key === col.k) : null; }
  unit(col) { const d = this.def(col); return (typeof d?.unit === 'function' ? d.unit(this.part(col.id).props) : d?.unit) || ''; }
  name(col) { const c = this.part(col.id), d = this.def(col); return d ? `${c.name || this.t(TYPES[c.type].name)} · ${this.t(d.label)}` : '?'; }
  /** Everything there is to write down: [{ id, k, m }]. */
  all(set) {
    const out = [];
    for (const c of this.app.scene.components) {
      const d = TYPES[c.type]; if (!d.optics) continue;
      if (!set) for (const m of d.measures || []) out.push({ id: c.id, k: m.key, m: 1 });
      for (const p of d.props) if ((!p.type || p.type === 'int') && !p.hidden && !p.more && !(p.when && !p.when(c.props))) out.push({ id: c.id, k: p.key });
    }
    return out;
  }
  read(col, world) {
    const c = this.part(col.id), d = this.def(col); if (!d) return null;
    const el = world.els.get(col.id), v = col.m ? d.get(el, world) : el.c.props[col.k];
    return Number.isFinite(v) ? +v.toPrecision(7) : null;
  }
  write() { const w = this.app.world; if (!this.table.cols.length) return; w.ready(1); this.change((t) => { t.rows.push(t.cols.map((c) => this.read(c, w))); }); }
  async sweep() {
    const T = this.table, s = T.sweep; if (!s || !T.cols[s.i] || T.cols[s.i].m) return;
    const col = T.cols[s.i], rows = [], run = (this.busy = Date.now()), S = this.app.scene, d = this.def(col), note = document.querySelector('#bn-note');
    this.render();
    for (let i = 0; i < s.n && this.busy === run; i++) {
      const v = clamp(s.a + ((s.b - s.a) * i) / (s.n - 1), d.min ?? -1e12, d.max ?? 1e12);
      const world = new OpticsWorld({ ...S, components: S.components.map((c) => (c.id === col.id ? { ...c, props: { ...c.props, [col.k]: v } } : c)) });
      world.t = this.app.world.t; world.ready(1);
      rows.push(T.cols.map((c) => this.read(c, world)));
      note.textContent = `${i + 1} / ${s.n}`;
      if (i % 3 === 2 || i === s.n - 1) { this.live = { ...T, rows }; this.draw(); }
      await new Promise((r) => setTimeout(r));
    }
    const done = this.busy === run; this.busy = 0; this.live = null; note.textContent = '';
    if (done) this.change((t) => { t.rows = rows; }); else this.render();
  }
  /** The straight line through a column of points: { k, b, r2 }. */
  static fit(P) {
    const n = P.length; if (n < 2) return null;
    let x = 0, y = 0; for (const [a, b] of P) { x += a / n; y += b / n; }
    let xx = 0, xy = 0, yy = 0; for (const [a, b] of P) { xx += (a - x) ** 2; xy += (a - x) * (b - y); yy += (b - y) ** 2; }
    return xx ? { k: xy / xx, b: y - (xy / xx) * x, r2: yy ? (xy * xy) / (xx * yy) : 1 } : null;
  }
  /** The columns that are drawn: all but the first (it goes along the bottom), the swept one, and those that stay the same. */
  shown(T) { return T.cols.map((_, i) => i).filter((i) => { if (!i || (T.sweep?.i === i && !T.cols[i].m)) return false; const v = T.rows.map((r) => r[i]).filter((x) => x !== null && x !== undefined); return v.length < 2 || v.some((x) => Math.abs(x - v[0]) > 1e-9 * Math.max(1, Math.abs(v[0]))); }); }
  render() {
    if (!this.open) return;
    const T = this.table, q = (s) => document.querySelector(s), app = this.app, host = q('#bn-table');
    host.textContent = '';
    const has = (c) => T.cols.some((d) => d.id === c.id && d.k === c.k && !d.m === !c.m), rest = this.all().filter((c) => !has(c));
    const pick = q('#bn-pick'); pick.textContent = '';
    pick.appendChild(app.dropdown([{ value: '', label: this.t('Add a column…') }, ...rest.map((c, i) => ({ value: i, label: this.name(c) }))], '', (i) => { if (i !== '') this.change((t) => { t.cols.push(rest[+i]); t.rows.forEach((r) => r.push(null)); if (!t.sweep && !rest[+i].m) t.sweep = { i: t.cols.length - 1, a: 0, b: 10, n: 11 }; }); }));
    const tb = document.createElement('table'), tr = document.createElement('tr');
    T.cols.forEach((c, i) => {
      const th = document.createElement('th'), b = document.createElement('button'); th.innerHTML = `<span>${escapeHtml(this.name(c))}</span><small>${escapeHtml(this.unit(c))}</small>`;
      b.className = 'ibtn sm'; b.innerHTML = ICONS.close; b.title = 'Take this column away'; b.onclick = () => this.change((t) => { t.cols.splice(i, 1); t.rows.forEach((r) => r.splice(i, 1)); if (t.sweep) { if (t.sweep.i === i) delete t.sweep; else if (t.sweep.i > i) t.sweep.i--; } });
      th.appendChild(b); tr.appendChild(th);
    });
    tb.appendChild(tr);
    T.rows.forEach((r, j) => {
      const row = document.createElement('tr'); row.dataset.l10n = 'off';
      T.cols.forEach((c, i) => { const td = document.createElement('td'); td.textContent = r[i] === null || r[i] === undefined ? '—' : String(+r[i].toPrecision(5)); row.appendChild(td); });
      const x = document.createElement('td'), b = document.createElement('button'); b.className = 'ibtn sm'; b.innerHTML = ICONS.trash; b.title = 'Delete this row'; b.onclick = () => this.change((t) => { t.rows.splice(j, 1); }); x.appendChild(b); row.appendChild(x);
      tb.appendChild(row);
    });
    if (T.cols.length) host.appendChild(tb);
    q('#bn-empty').hidden = !!T.cols.length;
    q('#bn-add').disabled = q('#bn-clear').disabled = !T.cols.length; q('#bn-csv').disabled = !T.rows.length;
    // the sweep
    const set = T.cols.map((c, i) => [c, i]).filter(([c]) => !c.m && this.def(c)), s = T.sweep, sw = q('#bn-sweep'); sw.textContent = '';
    q('#bn-sweeps').hidden = !set.length;
    if (set.length) {
      const now = s && set.some(([, i]) => i === s.i) ? s : { i: set[0][1], a: 0, b: 10, n: 11 }, col = T.cols[now.i], u = this.unit(col), put = (k, v) => this.change((t) => { t.sweep = { ...now, [k]: v }; });
      if (now !== s) { this.app.scene.settings.table = validTable({ ...T, sweep: now }); }
      app.row(sw, 'Value', app.dropdown(set.map(([c, i]) => ({ value: i, label: this.name(c) })), now.i, (i) => put('i', +i)));
      app.row(sw, 'From', app.numberInput(now.a, u, (v) => put('a', v))); app.row(sw, 'To', app.numberInput(now.b, u, (v) => put('b', v)));
      app.row(sw, 'Steps', app.numberInput(now.n, '', (v) => put('n', v), { min: 2, max: 200, int: true }));
    }
    q('#bn-go').textContent = this.busy ? 'Stop' : 'Measure them all'; q('#bn-fit').setAttribute('aria-checked', String(!!T.fit));
    // the lines
    const list = q('#bn-fits'); list.textContent = '';
    if (T.fit) for (const i of this.shown(T)) {
      const c = T.cols[i];
      const f = Bench.fit(T.rows.filter((r) => r[0] !== null && r[i] !== null).map((r) => [r[0], r[i]])); if (!f) continue;
      if (Math.abs(f.b) < 1e-9 * Math.max(...T.rows.map((r) => Math.abs(r[i] || 0)))) f.b = 0;
      if (f.r2 < 1e-9) f.k = 0;
      const uy = this.unit(c), ux = this.unit(T.cols[0]), d = document.createElement('div'); d.className = 'ro';
      d.innerHTML = `<span>${escapeHtml(this.name(c))}</span><b data-l10n="off">${escapeHtml(`${+f.k.toPrecision(4)} ${uy || '1'}${ux ? '/' + (ux.includes('/') ? `(${ux})` : ux) : ''} · x ${f.b < 0 ? '−' : '+'} ${+Math.abs(f.b).toPrecision(4)}${uy ? ' ' + uy : ''}   R² = ${f.r2.toFixed(4)}`)}</b>`; list.appendChild(d);
    }
    this.draw();
  }
  draw() {
    if (!this.open) return;
    const T = this.live || this.table, cv = document.querySelector('#bn-canvas'), ctx = cv.getContext('2d'), dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const css = getComputedStyle(document.documentElement), v = (n) => css.getPropertyValue(n).trim(), ink = v('--ink-2'), grid = v('--scope-grid'), font = (s, w = 500) => `${w} ${s}px ${SCOPE_FONT}`;
    ctx.font = font(12); ctx.fillStyle = ink; ctx.textBaseline = 'middle';
    const Y = this.shown(T), pts = Y.map((i) => T.rows.filter((r) => r[0] !== null && r[i] !== null).map((r) => [r[0], r[i]]));
    const flat = pts.flat(); if (!flat.length) { ctx.textAlign = 'center'; ctx.fillText(this.t('The first column goes along the bottom, the others up'), W / 2, H / 2); return; }
    const units = [...new Set(Y.map((i) => this.unit(T.cols[i])))], L = 64, R = units.length > 1 ? 64 : 18, top = 12, bot = 40, pw = W - L - R, ph = H - top - bot;
    const range = (a) => { let lo = Math.min(...a), hi = Math.max(...a); if (hi - lo < 1e-9 * Math.max(1, Math.abs(hi))) { lo -= Math.abs(lo) * 0.1 || 1; hi += Math.abs(hi) * 0.1 || 1; } const s = niceCeil((hi - lo) / 5); return [Math.floor(lo / s + 1e-9) * s, Math.ceil(hi / s - 1e-9) * s, s]; };
    const X = range(flat.map((p) => p[0])), U = units.map((u) => range(pts.flatMap((p, k) => (this.unit(T.cols[Y[k]]) === u ? p.map((q) => q[1]) : [])))), x = (a) => L + ((a - X[0]) / (X[1] - X[0])) * pw, y = (b, k) => top + ph - ((b - U[k][0]) / (U[k][1] - U[k][0])) * ph;
    ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.font = font(10.5);
    const tick = (q) => String(+q.toPrecision(5));
    for (let a = X[0]; a <= X[1] + X[2] / 2; a += X[2]) { const p = Math.round(x(a)) + 0.5; ctx.beginPath(); ctx.moveTo(p, top); ctx.lineTo(p, top + ph); ctx.stroke(); ctx.textAlign = 'center'; ctx.fillText(tick(Math.abs(a) < X[2] * 1e-6 ? 0 : a), p, top + ph + 12); }
    U.slice(0, 2).forEach((u, k) => { for (let b = u[0]; b <= u[1] + u[2] / 2; b += u[2]) { const p = Math.round(y(b, k)) + 0.5; if (!k) { ctx.beginPath(); ctx.moveTo(L, p); ctx.lineTo(L + pw, p); ctx.stroke(); } ctx.textAlign = k ? 'left' : 'right'; ctx.fillText(`${tick(Math.abs(b) < u[2] * 1e-6 ? 0 : b)}`, k ? L + pw + 6 : L - 6, p); } ctx.textAlign = k ? 'right' : 'left'; ctx.fillText(units[k], k ? L + pw - 4 : L + 4, top + 6); });
    ctx.textAlign = 'center'; ctx.fillStyle = ink; ctx.fillText(`${this.name(T.cols[0])}${this.unit(T.cols[0]) ? ` (${this.unit(T.cols[0])})` : ''}`, L + pw / 2, H - 10);
    pts.forEach((P, k) => {
      const u = Math.min(units.indexOf(this.unit(T.cols[Y[k]])), 9), col = PALETTE[(k + 1) % PALETTE.length]; ctx.strokeStyle = ctx.fillStyle = col; ctx.lineWidth = 1.7;
      const f = T.fit && Bench.fit(P);
      ctx.save(); ctx.beginPath(); ctx.rect(L, top, pw, ph); ctx.clip(); ctx.beginPath(); if (f) { ctx.moveTo(x(X[0]), y(f.k * X[0] + f.b, u)); ctx.lineTo(x(X[1]), y(f.k * X[1] + f.b, u)); } else P.forEach(([a, b], i) => (i ? ctx.lineTo(x(a), y(b, u)) : ctx.moveTo(x(a), y(b, u)))); ctx.stroke(); ctx.restore();
      if (P.length <= 60 || f) for (const [a, b] of P) { ctx.beginPath(); ctx.arc(x(a), y(b, u), 3, 0, 7); ctx.fill(); }
      ctx.textAlign = 'right'; ctx.font = font(11, 600); if (pts.length > 1) ctx.fillText(this.name(T.cols[Y[k]]), L + pw - 6, top + 22 + k * 15);
    });
    if (this.at !== null && this.at !== undefined && this.at >= L && this.at <= L + pw) {
      const a = X[0] + ((this.at - L) / pw) * (X[1] - X[0]); let r = null; for (const q of T.rows) if (q[0] !== null && (!r || Math.abs(q[0] - a) < Math.abs(r[0] - a))) r = q;
      if (r) { const S = T.cols.map((c, i) => `${this.name(c)}: ${r[i] === null ? '—' : +r[i].toPrecision(5)} ${this.unit(c)}`); ctx.font = font(11); const w = Math.max(...S.map((s) => ctx.measureText(s).width)) + 16, px = x(r[0]), bx = px + w + 10 > W ? px - w - 8 : px + 8; ctx.strokeStyle = ink; ctx.beginPath(); ctx.moveTo(px, top); ctx.lineTo(px, top + ph); ctx.stroke(); ctx.fillStyle = v('--tip'); ctx.beginPath(); ctx.roundRect(bx, top + 4, w, S.length * 16 + 8, 7); ctx.fill(); ctx.fillStyle = v('--tip-ink'); ctx.textAlign = 'left'; S.forEach((s, i) => ctx.fillText(s, bx + 8, top + 16 + i * 16)); }
    }
  }
  async csv() {
    const T = this.table, q = (s) => `"${s.replace(/"/g, '""')}"`, rows = [T.cols.map((c) => q(`${this.name(c)} (${this.unit(c)})`)).join(','), ...T.rows.map((r) => r.map((x) => x ?? '').join(','))];
    if (await this.app.saveBlob(new Blob(['\ufeff' + rows.join('\r\n') + '\r\n'], { type: 'text/csv' }), `${this.app.safeName()}.csv`, 'CSV file', 'csv')) this.app.toast('Exported CSV');
  }
}
