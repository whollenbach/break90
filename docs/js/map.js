import { dist, bearing, local } from './geo.js';
const R = Math.PI / 180, PX = 4;
const merc = p => ({ x: (p.lon + 180) / 360, y: (1 - Math.log(Math.tan(Math.PI / 4 + p.lat * R / 2)) / Math.PI) / 2 });
const unmerc = m => ({ lon: m.x * 360 - 180, lat: (2 * Math.atan(Math.exp((1 - 2 * m.y) * Math.PI)) - Math.PI / 2) / R });
const TILE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/';
const C = { rough: '#1f5a32', tuft: '#2a6d3c', tuft2: '#184a29', fair: '#4b9a45', fair2: '#56a84d', green: '#8ccf5a', fringe: '#3f8a3e', sand: '#ecd08f', water: '#3b7dd8', wave: '#6aa5ec' };

export class HoleMap {
  constructor(cv, on) {
    this.cv = cv; this.on = on; this.c = { x: 0, y: 0 }; this.scale = 1; this.rot = 0; this.hole = null; this.ptr = new Map(); this.tiles = new Map(); this.low = document.createElement('canvas');
    this.ro = new ResizeObserver(() => this.size()); this.ro.observe(cv); this.size();
    cv.addEventListener('pointerdown', e => this.down(e)); cv.addEventListener('pointermove', e => this.move(e));
    for (const k of ['pointerup', 'pointercancel']) cv.addEventListener(k, e => this.up(e));
    cv.addEventListener('wheel', e => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY / 400), e.offsetX, e.offsetY); }, { passive: false });
  }
  destroy() { this.ro.disconnect(); cancelAnimationFrame(this.raf); this.dead = true; }
  size() { const r = this.cv.getBoundingClientRect(), d = Math.min(3, devicePixelRatio || 1); if (!r.width) return; this.w = r.width; this.h = r.height; this.cv.width = r.width * d; this.cv.height = r.height * d; this.d = d; if (this.pendingFit) this.fit(...this.pendingFit); this.draw(); }
  to(p) { const m = merc(p), x = (m.x - this.c.x) * this.scale, y = (m.y - this.c.y) * this.scale, c = Math.cos(this.rot), s = Math.sin(this.rot); return { x: this.w / 2 + x * c - y * s, y: this.h / 2 + x * s + y * c }; }
  from(px, py) { const x = px - this.w / 2, y = py - this.h / 2, c = Math.cos(this.rot), s = Math.sin(this.rot); return unmerc({ x: this.c.x + (x * c + y * s) / this.scale, y: this.c.y + (-x * s + y * c) / this.scale }); }
  ppm() { const p = unmerc(this.c), q = { lat: p.lat + .001, lon: p.lon }, a = this.to(p), b = this.to(q); return Math.hypot(a.x - b.x, a.y - b.y) / dist(p, q); }
  /** Turns the hole so that the green is at the top. */
  fit(tee, green, pad = 64) {
    if (!this.w) { this.pendingFit = [tee, green, pad]; return; } this.pendingFit = null;
    const a = merc(tee), b = merc(green); this.rot = -bearing(tee, green); this.c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    this.scale = Math.max(60, this.h - pad * 2) / Math.max(1e-9, Math.hypot(a.x - b.x, a.y - b.y)); this.cap(); this.draw();
  }
  look(p, metresAcross) { this.rot = 0; this.c = merc(p); this.scale = 1e7; if (!this.w) { this.w = 390; this.h = 500; } this.scale *= this.w / metresAcross / this.ppm(); this.draw(); }
  cap() { this.scale = Math.min(256 * 2 ** 21, Math.max(256 * 2 ** 10, this.scale)); }
  zoom(k, x = this.w / 2, y = this.h / 2) { const p = merc(this.from(x, y)); this.scale *= k; this.cap(); const q = merc(this.from(x, y)); this.c.x += p.x - q.x; this.c.y += p.y - q.y; this.draw(); }
  pos(e) { const r = this.cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  down(e) {
    this.cv.setPointerCapture(e.pointerId); const p = this.pos(e); this.ptr.set(e.pointerId, p); this.moved = this.ptr.size > 1; this.start = p;
    const t = this.hole?.target && this.to(this.hole.target); this.drag = this.ptr.size === 1 && t && Math.hypot(t.x - p.x, t.y - p.y) < 36;
  }
  move(e) {
    if (!this.ptr.has(e.pointerId)) return; const p = this.pos(e), o = this.ptr.get(e.pointerId);
    if (Math.hypot(p.x - this.start.x, p.y - this.start.y) > 7) this.moved = true;
    if (this.ptr.size === 2) { const [q] = [...this.ptr].filter(([k]) => k !== e.pointerId).map(x => x[1]); this.ptr.set(e.pointerId, p); this.zoom(Math.hypot(p.x - q.x, p.y - q.y) / Math.max(1, Math.hypot(o.x - q.x, o.y - q.y)), (p.x + q.x) / 2, (p.y + q.y) / 2); return; }
    this.ptr.set(e.pointerId, p); if (!this.moved) return;
    if (this.drag) this.on.target?.(this.from(p.x, p.y - 26));
    else { const a = merc(this.from(o.x, o.y)), b = merc(this.from(p.x, p.y)); this.c.x += a.x - b.x; this.c.y += a.y - b.y; this.draw(); }
  }
  up(e) { const p = this.pos(e); if (e.type === 'pointerup' && !this.moved && this.ptr.size === 1) this.on.tap?.(this.from(p.x, p.y)); this.ptr.delete(e.pointerId); this.drag = false; if (this.ptr.size) this.start = [...this.ptr.values()][0]; }
  set(h) { this.hole = h; this.draw(); }
  draw() { if (this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; if (!this.dead) this.paint(); }); }
  path(g, pts, k, close = true) { g.beginPath(); pts.forEach((p, i) => { const s = this.to(p); g[i ? 'lineTo' : 'moveTo'](s.x / k, s.y / k); }); if (close) g.closePath(); }
  terrain() {
    const g = this.low.getContext('2d'), w = Math.ceil(this.w / PX), h = Math.ceil(this.h / PX), H = this.hole; if (this.low.width !== w || this.low.height !== h) { this.low.width = w; this.low.height = h; }
    g.fillStyle = C.rough; g.fillRect(0, 0, w, h); const ppm = this.ppm() / PX;
    const step = 14, o = this.to(unmerc({ x: Math.round(this.c.x * 1e4) / 1e4, y: Math.round(this.c.y * 1e4) / 1e4 })), ox = Math.round(o.x / PX), oy = Math.round(o.y / PX);
    for (let y = -2; y < h / step + 2; y++) for (let x = -2; x < w / step + 2; x++) { const X = x - Math.floor(ox / step), Y = y - Math.floor(oy / step), r = ((X * 73856093) ^ (Y * 19349663)) >>> 0; g.fillStyle = r & 1 ? C.tuft : C.tuft2; const px = x * step + (((ox % step) + step) % step) + r % 9, py = y * step + (((oy % step) + step) % step) + (r >> 4) % 9; g.fillRect(px, py, 1, 2); g.fillRect(px + 2, py, 1, 2); g.fillRect(px + 1, py + 1, 1, 1); }
    if (!H?.geo) return; const G = H.geo;
    const fill = (pts, c) => { this.path(g, pts, PX); g.fillStyle = c; g.fill(); };
    if (G.fair?.length) G.fair.forEach(f => { fill(f, C.fair); g.save(); this.path(g, f, PX); g.clip(); g.fillStyle = C.fair2; for (let y = 0; y < h; y += 12) g.fillRect(0, y, w, 6); g.restore(); });
    else if (G.tee && G.green?.c && dist(G.tee, G.green.c) > 210) { this.path(g, G.line?.length > 1 ? G.line : [G.tee, G.green.c], PX, false); g.lineCap = g.lineJoin = 'round'; g.setLineDash([]); g.strokeStyle = C.fair; g.lineWidth = Math.max(3, 24 * ppm); g.stroke(); }
    for (const z of G.haz ?? []) if (z.poly) { fill(z.poly, z.kind === 'water' ? C.water : C.sand); if (z.kind === 'water') { g.save(); this.path(g, z.poly, PX); g.clip(); g.fillStyle = C.wave; for (let y = 2; y < h; y += 6) for (let x = (y % 12) / 2; x < w; x += 9) g.fillRect(x | 0, y, 3, 1); g.restore(); } } else if (z.p) { const s = this.to(z.p); g.fillStyle = z.kind === 'water' ? C.water : C.sand; g.fillRect(s.x / PX - 2 | 0, s.y / PX - 1 | 0, 5, 3); }
    if (G.green?.c) {
      if (G.green.poly) { this.path(g, G.green.poly, PX); g.strokeStyle = C.fringe; g.lineWidth = 3; g.stroke(); fill(G.green.poly, C.green); }
      else { const s = this.to(G.green.c), r = Math.max(3, (G.green.f && G.green.b ? dist(G.green.f, G.green.b) / 2 : 12) * ppm); g.fillStyle = C.fringe; g.beginPath(); g.arc(s.x / PX, s.y / PX, r + 1.5, 0, 7); g.fill(); g.fillStyle = C.green; g.beginPath(); g.arc(s.x / PX, s.y / PX, r, 0, 7); g.fill(); }
    }
    if (G.tee) { const s = this.to(G.tee); g.fillStyle = C.fair2; g.fillRect(s.x / PX - 3 | 0, s.y / PX - 2 | 0, 7, 5); }
  }
  tile(z, x, y) {
    const k = `${z}/${y}/${x}`; let t = this.tiles.get(k);
    if (!t) { t = new Image(); t.onload = () => { t.ok = true; this.draw(); }; t.onerror = () => { t.bad = true; this.failed = true; this.on.tileError?.(); }; t.src = `${TILE}${k}?token=${encodeURIComponent(this.hole.key)}`; this.tiles.set(k, t); if (this.tiles.size > 220) this.tiles.delete(this.tiles.keys().next().value); }
    return t.ok ? t : null;
  }
  imagery(g) {
    const z = Math.max(3, Math.min(19, Math.round(Math.log2(this.scale / 256) + .4))), n = 2 ** z, cs = [[0, 0], [this.w, 0], [0, this.h], [this.w, this.h]].map(([x, y]) => merc(this.from(x, y)));
    const x0 = Math.floor(Math.min(...cs.map(c => c.x)) * n), x1 = Math.floor(Math.max(...cs.map(c => c.x)) * n), y0 = Math.floor(Math.min(...cs.map(c => c.y)) * n), y1 = Math.floor(Math.max(...cs.map(c => c.y)) * n);
    if ((x1 - x0) * (y1 - y0) > 120) return; g.save(); g.translate(this.w / 2, this.h / 2); g.rotate(this.rot); const s = this.scale / n;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const X = (x / n - this.c.x) * this.scale, Y = (y / n - this.c.y) * this.scale; let t = this.tile(z, x, y); if (t) { g.drawImage(t, X, Y, s + .6, s + .6); continue; } for (let u = 1; u < 4; u++) { const p = this.tiles.get(`${z - u}/${y >> u}/${x >> u}`); if (p?.ok) { const q = 256 >> u; g.drawImage(p, (x & (1 << u) - 1) * q, (y & (1 << u) - 1) * q, q, q, X, Y, s + .6, s + .6); break; } } }
    g.restore();
  }
  paint() {
    if (!this.w || !this.hole) return; const g = this.cv.getContext('2d'), H = this.hole, G = H.geo ?? {}, sat = H.mode === 'sat' && H.key; g.setTransform(this.d, 0, 0, this.d, 0, 0);
    if (sat) { g.fillStyle = '#16301f'; g.fillRect(0, 0, this.w, this.h); this.imagery(g); } else { this.terrain(); g.imageSmoothingEnabled = false; g.drawImage(this.low, 0, 0, this.low.width * PX, this.low.height * PX); g.imageSmoothingEnabled = true; }
    const dot = (p, c, r = 6) => { const s = this.to(p); g.fillStyle = '#0c1a13'; g.fillRect(s.x - r - 2, s.y - r - 2, r * 2 + 4, r * 2 + 4); g.fillStyle = c; g.fillRect(s.x - r, s.y - r, r * 2, r * 2); };
    const line = (a, b, c) => { const p = this.to(a), q = this.to(b); for (const [w, k] of [[6, '#0c1a13'], [3, c]]) { g.strokeStyle = k; g.lineWidth = w; g.setLineDash([10, 6]); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); } g.setLineDash([]); };
    if (sat && G.green?.poly) { this.path(g, G.green.poly, 1); g.strokeStyle = '#f6efd6'; g.lineWidth = 2; g.stroke(); }
    if (sat || H.edit) for (const z of G.haz ?? []) { if (z.p) dot(z.p, z.kind === 'water' ? C.water : C.sand, 4); else if (sat) { this.path(g, z.poly, 1); g.strokeStyle = z.kind === 'water' ? C.wave : C.sand; g.lineWidth = 1.5; g.stroke(); } }
    if (G.tee && (sat || H.edit)) dot(G.tee, '#f6efd6', 5);
    if (H.edit) { if (G.green?.f) dot(G.green.f, '#8ccf5a', 4); if (G.green?.b) dot(G.green.b, '#8ccf5a', 4); }
    for (const a of H.arcs ?? []) { const s = this.to(H.start), r = a.m * this.ppm(); g.strokeStyle = 'rgba(246,239,214,.65)'; g.lineWidth = 2; const up = H.target ? this.to(H.target) : { x: s.x, y: s.y - 9 }, t = Math.atan2(up.y - s.y, up.x - s.x); g.beginPath(); g.arc(s.x, s.y, r, t - .32, t + .32); g.stroke(); this.tag(g, a.name, s.x + r * Math.cos(t + .32), s.y + r * Math.sin(t + .32), 12); }
    if (H.start && H.target) { line(H.start, H.target, '#f6efd6'); if (G.green?.c) line(H.target, G.green.c, '#ffd84d'); }
    for (const s of H.shots ?? []) dot(s.p, '#ff9f5a', 3);
    if (G.green?.c) { const s = this.to(G.green.c); g.fillStyle = '#0c1a13'; g.fillRect(s.x - 2, s.y - 34, 5, 36); g.fillStyle = '#f6efd6'; g.fillRect(s.x - 1, s.y - 33, 3, 34); g.fillStyle = '#e4433a'; for (let i = 0; i < 4; i++) g.fillRect(s.x + 2, s.y - 33 + i * 3, [18, 14, 14, 8][i], 3.3); }
    if (H.target) { const s = this.to(H.target); for (const [w, c] of [[7, '#0c1a13'], [3, '#ffd84d']]) { g.strokeStyle = c; g.lineWidth = w; g.strokeRect(s.x - 13, s.y - 13, 26, 26); } g.fillStyle = '#ffd84d'; g.fillRect(s.x - 2, s.y - 2, 4, 4); if (H.labels) { const a = this.to(H.start), b = G.green?.c && this.to(G.green.c); this.tag(g, H.labels[0], (a.x + s.x) / 2, (a.y + s.y) / 2); if (b && H.labels[1]) this.tag(g, H.labels[1], (b.x + s.x) / 2, (b.y + s.y) / 2); } }
    if (H.me) { const s = this.to(H.me), r = (H.acc ?? 0) * this.ppm(); g.fillStyle = 'rgba(90,170,255,.22)'; g.beginPath(); g.arc(s.x, s.y, r, 0, 7); g.fill(); dot(H.me, '#5aaaff', 6); }
  }
  tag(g, t, x, y, f = 18) { g.font = `700 ${f}px Body, sans-serif`; const w = g.measureText(t).width + 14, h = f + 8; x = Math.max(w / 2 + 4, Math.min(this.w - w / 2 - 4, x)); g.fillStyle = '#0c1a13'; g.fillRect(x - w / 2, y - h / 2, w, h); g.fillStyle = '#f6efd6'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y + 1); }
}
