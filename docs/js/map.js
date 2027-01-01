import { dist, bearing, local } from './geo.js';
const R = Math.PI / 180;
const merc = p => ({ x: (p.lon + 180) / 360, y: (1 - Math.log(Math.tan(Math.PI / 4 + p.lat * R / 2)) / Math.PI) / 2 });
const unmerc = m => ({ lon: m.x * 360 - 180, lat: (2 * Math.atan(Math.exp((1 - 2 * m.y) * Math.PI)) - Math.PI / 2) / R });
const TILE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/';
const NGI = 'https://aerial.openstreetmap.org.za/ngi-aerial/';
/** With a key the newer Esri photo is used, otherwise South Africa's national aerial photo. */
const src = (key, z, x, y) => key ? `${TILE}${z}/${y}/${x}?token=${encodeURIComponent(key)}` : `${NGI}${z}/${x}/${y}.jpg`;
/** Loads the photos for a whole course once, so that holes with no signal still show them. */
export async function savePhotos(holes, step) {
  const want = new Set();
  for (const z of [17, 18]) for (const h of holes) { const n = 2 ** z, ps = [h.tee, h.green.c, ...(h.line ?? [])].map(merc), pad = 45 / 4e7 / .87; for (let x = Math.floor((Math.min(...ps.map(p => p.x)) - pad) * n); x <= (Math.max(...ps.map(p => p.x)) + pad) * n; x++) for (let y = Math.floor((Math.min(...ps.map(p => p.y)) - pad) * n); y <= (Math.max(...ps.map(p => p.y)) + pad) * n; y++) want.add(src('', z, x, y)); }
  const list = [...want]; let ok = 0, done = 0;
  await Promise.all([0, 1, 2].map(async () => { while (list.length) { const u = list.pop(); await new Promise(r => { const i = new Image(); i.onload = () => { ok++; r(); }; i.onerror = () => { forget(u); r(); }; i.src = u; }); step?.(++done, want.size); } }));
  return ok === want.size;
}
const forget = u => globalThis.caches?.open('photos-1').then(c => c.delete(u)).catch(() => {});
const C = { ink: '#1c3b2b', rough: '#7fae7d', tuft: '#659867', fair: '#a8cf82', fair2: '#bcdb95', green: '#d9ecae', fringe: '#8fbf74', sand: '#f6e6bd', water: '#a9cfe0', wave: '#fffaf0', cream: '#fffaf0', gold: '#f2c14e', red: '#b8402f' };

export class HoleMap {
  constructor(cv, on) {
    this.cv = cv; this.on = on; this.c = { x: 0, y: 0 }; this.scale = 1; this.rot = 0; this.hole = null; this.ptr = new Map(); this.tiles = new Map();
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
    this.touched = Date.now();
    this.cv.setPointerCapture(e.pointerId); const p = this.pos(e); this.ptr.set(e.pointerId, p); this.moved = this.ptr.size > 1; this.start = p;
    const t = this.hole?.target && this.to(this.hole.target); this.drag = this.ptr.size === 1 && t && Math.hypot(t.x - p.x, t.y - p.y) < 46; if (this.drag) this.grab = { x: t.x - p.x, y: t.y - p.y };
  }
  move(e) {
    if (!this.ptr.has(e.pointerId)) return; const p = this.pos(e), o = this.ptr.get(e.pointerId);
    if (Math.hypot(p.x - this.start.x, p.y - this.start.y) > 7) this.moved = true;
    if (this.ptr.size === 2) { const [q] = [...this.ptr].filter(([k]) => k !== e.pointerId).map(x => x[1]); this.ptr.set(e.pointerId, p); this.zoom(Math.hypot(p.x - q.x, p.y - q.y) / Math.max(1, Math.hypot(o.x - q.x, o.y - q.y)), (p.x + q.x) / 2, (p.y + q.y) / 2); return; }
    this.ptr.set(e.pointerId, p); if (!this.moved) return;
    if (this.drag) this.on.target?.(this.from(p.x + this.grab.x, p.y + this.grab.y));
    else { const a = merc(this.from(o.x, o.y)), b = merc(this.from(p.x, p.y)); this.c.x += a.x - b.x; this.c.y += a.y - b.y; this.draw(); }
  }
  up(e) { const p = this.pos(e); if (e.type === 'pointerup' && !this.moved && this.ptr.size === 1) this.on.tap?.(this.from(p.x, p.y)); this.ptr.delete(e.pointerId); this.drag = false; if (this.ptr.size) this.start = [...this.ptr.values()][0]; }
  set(h) { this.hole = h; this.draw(); }
  draw() { if (this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; if (!this.dead) this.paint(); }); }
  path(g, pts, k, close = true) { g.beginPath(); pts.forEach((p, i) => { const s = this.to(p); g[i ? 'lineTo' : 'moveTo'](s.x / k, s.y / k); }); if (close) g.closePath(); }
  /** The drawn hole, in the style of a printed yardage book. */
  terrain(g) {
    const H = this.hole, w = this.w, h = this.h, ppm = this.ppm(); g.fillStyle = C.rough; g.fillRect(0, 0, w, h); g.lineCap = g.lineJoin = 'round';
    const step = 58, o = this.to(unmerc({ x: Math.round(this.c.x * 1e4) / 1e4, y: Math.round(this.c.y * 1e4) / 1e4 })), mod = (a, b) => ((a % b) + b) % b;
    g.strokeStyle = C.tuft; g.lineWidth = 2; g.beginPath();
    for (let y = -1; y < h / step + 1; y++) for (let x = -1; x < w / step + 1; x++) { const r = (((x - Math.floor(o.x / step)) * 73856093) ^ ((y - Math.floor(o.y / step)) * 19349663)) >>> 0, a = x * step + mod(o.x, step) + r % 36, b = y * step + mod(o.y, step) + (r >> 5) % 36; g.moveTo(a - 5, b - 5); g.lineTo(a - 2, b); g.moveTo(a, b - 8); g.lineTo(a, b); g.moveTo(a + 5, b - 5); g.lineTo(a + 2, b); }
    g.stroke(); const G = H?.geo; if (!G) return;
    const shape = (pts, fill, lw = 2.5) => { this.path(g, pts, 1); g.fillStyle = fill; g.fill(); g.strokeStyle = C.ink; g.lineWidth = lw; g.stroke(); };
    const clip = (pts, fn) => { g.save(); this.path(g, pts, 1); g.clip(); fn(); g.restore(); };
    if (G.fair?.length) G.fair.forEach(f => { shape(f, C.fair); clip(f, () => { g.strokeStyle = C.fair2; g.lineWidth = 13; g.beginPath(); for (let d = -h; d < w; d += 30) { g.moveTo(d, h); g.lineTo(d + h, 0); } g.stroke(); }); this.path(g, f, 1); g.strokeStyle = C.ink; g.lineWidth = 2.5; g.stroke(); });
    else if (G.tee && G.green?.c && dist(G.tee, G.green.c) > 210) for (const [c, lw] of [[C.ink, 5], [C.fair, 0]]) { this.path(g, G.line?.length > 1 ? G.line : [G.tee, G.green.c], 1, false); g.strokeStyle = c; g.lineWidth = Math.max(10, 24 * ppm) + lw; g.stroke(); }
    for (const z of G.haz ?? []) {
      if (!z.poly) { const s = this.to(z.p); g.fillStyle = z.kind === 'water' ? C.water : C.sand; g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.ellipse(s.x, s.y, 11, 7, 0, 0, 7); g.fill(); g.stroke(); continue; }
      shape(z.poly, z.kind === 'water' ? C.water : C.sand, 2);
      if (z.kind === 'water') clip(z.poly, () => { g.strokeStyle = C.wave; g.lineWidth = 2; g.beginPath(); for (let y = 6; y < h; y += 15) for (let x = (y % 2) * 12; x < w; x += 32) { g.moveTo(x, y); g.quadraticCurveTo(x + 5, y - 5, x + 10, y); g.quadraticCurveTo(x + 15, y + 5, x + 20, y); } g.stroke(); });
    }
    if (G.green?.c) { if (G.green.poly) { this.path(g, G.green.poly, 1); g.strokeStyle = C.ink; g.lineWidth = 12; g.stroke(); g.strokeStyle = C.fringe; g.lineWidth = 7; g.stroke(); shape(G.green.poly, C.green, 1.5); } else { const s = this.to(G.green.c), r = Math.max(9, (G.green.f && G.green.b ? dist(G.green.f, G.green.b) / 2 : 12) * ppm); g.beginPath(); g.arc(s.x, s.y, r, 0, 7); g.fillStyle = C.green; g.fill(); g.strokeStyle = C.ink; g.lineWidth = 2.5; g.stroke(); } }
    if (G.tee) { const s = this.to(G.tee); g.fillStyle = C.fair2; g.strokeStyle = C.ink; g.lineWidth = 2.5; g.beginPath(); g.roundRect(s.x - 17, s.y - 10, 34, 20, 6); g.fill(); g.stroke(); }
  }
  tile(z, x, y) {
    const k = `${z}/${y}/${x}`; let t = this.tiles.get(k);
    if (!t) { t = new Image(); const url = src(this.hole.key, z, x, y); let tries = 0; t.onload = () => { t.ok = true; this.draw(); }; t.onerror = () => { forget(url); if (this.dead) return; if (++tries < 4) setTimeout(() => { if (!this.dead) t.src = url; }, 1200 * tries); else this.on.tileError?.(); }; t.src = url; this.tiles.set(k, t); if (this.tiles.size > 220) this.tiles.delete(this.tiles.keys().next().value); }
    return t.ok ? t : null;
  }
  imagery(g) {
    const z = Math.max(3, Math.min(19, Math.round(Math.log2(this.scale / 256) + (this.d > 1 ? .9 : .4)))), n = 2 ** z, cs = [[0, 0], [this.w, 0], [0, this.h], [this.w, this.h]].map(([x, y]) => merc(this.from(x, y)));
    const x0 = Math.floor(Math.min(...cs.map(c => c.x)) * n), x1 = Math.floor(Math.max(...cs.map(c => c.x)) * n), y0 = Math.floor(Math.min(...cs.map(c => c.y)) * n), y1 = Math.floor(Math.max(...cs.map(c => c.y)) * n);
    if ((x1 - x0) * (y1 - y0) > 120) return; g.save(); g.translate(this.w / 2, this.h / 2); g.rotate(this.rot); const s = this.scale / n;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const X = (x / n - this.c.x) * this.scale, Y = (y / n - this.c.y) * this.scale; let t = this.tile(z, x, y); if (t) { g.drawImage(t, X, Y, s + .6, s + .6); continue; } for (let u = 1; u < 4; u++) { const p = this.tiles.get(`${z - u}/${y >> u}/${x >> u}`); if (p?.ok) { const q = 256 >> u; g.drawImage(p, (x & (1 << u) - 1) * q, (y & (1 << u) - 1) * q, q, q, X, Y, s + .6, s + .6); break; } } }
    g.restore();
  }
  paint() {
    if (!this.w || !this.hole) return; const g = this.cv.getContext('2d'), H = this.hole, G = H.geo ?? {}, sat = H.mode === 'sat'; g.setTransform(this.d, 0, 0, this.d, 0, 0);
    if (sat) { g.fillStyle = C.ink; g.fillRect(0, 0, this.w, this.h); this.imagery(g); } else this.terrain(g);
    const dot = (p, c, r = 6) => { const s = this.to(p); g.beginPath(); g.arc(s.x, s.y, r + 1, 0, 7); g.fillStyle = c; g.fill(); g.strokeStyle = C.ink; g.lineWidth = 2.5; g.stroke(); };
    const line = (a, b, c) => { const p = this.to(a), q = this.to(b); for (const [w, k] of [[7, C.ink], [3, c]]) { g.strokeStyle = k; g.lineWidth = w; g.lineCap = 'round'; g.setLineDash([]); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke(); } g.setLineDash([]); };
    if (sat && G.green?.poly) { this.path(g, G.green.poly, 1); g.strokeStyle = C.cream; g.lineWidth = 2; g.stroke(); }
    if (sat || H.edit) for (const z of G.haz ?? []) { if (z.p) dot(z.p, z.kind === 'water' ? C.water : C.sand, 4); else if (sat) { this.path(g, z.poly, 1); g.strokeStyle = z.kind === 'water' ? C.wave : C.sand; g.lineWidth = 1.5; g.stroke(); } }
    if (G.tee && (sat || H.edit)) dot(G.tee, C.cream, 5);
    if (H.edit) { if (G.green?.f) dot(G.green.f, C.green, 4); if (G.green?.b) dot(G.green.b, C.green, 4); }
    for (const a of H.arcs ?? []) { const s = this.to(H.start), r = a.m * this.ppm(); g.strokeStyle = 'rgba(28,59,43,.6)'; g.lineWidth = 2; const up = H.target ? this.to(H.target) : { x: s.x, y: s.y - 9 }, t = Math.atan2(up.y - s.y, up.x - s.x); g.beginPath(); g.arc(s.x, s.y, r, t - .32, t + .32); g.stroke(); this.tag(g, a.name, s.x + r * Math.cos(t + .32), s.y + r * Math.sin(t + .32), 12); }
    if (H.start && H.target) { line(H.start, H.target, C.cream); if (G.green?.c && dist(H.target, G.green.c) > 8) line(H.target, G.green.c, C.gold); }
    for (const l of H.legs ?? []) { line(l.from.p, l.to.p, '#e79a92'); const a = this.to(l.from.p), b = this.to(l.to.p); this.tag(g, l.label, (a.x + b.x) / 2, (a.y + b.y) / 2, 13); }
    if (H.start) dot(H.start, C.cream, 6);
    for (const s of H.shots ?? []) dot(s.p, '#e79a92', 4);
    if (G.green?.c) { const s = this.to(G.green.c); g.lineCap = g.lineJoin = 'round'; g.strokeStyle = C.ink; g.lineWidth = 3; g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(s.x, s.y - 38); g.stroke(); g.fillStyle = C.red; g.beginPath(); g.moveTo(s.x, s.y - 38); g.quadraticCurveTo(s.x + 12, s.y - 42, s.x + 24, s.y - 32); g.quadraticCurveTo(s.x + 12, s.y - 26, s.x, s.y - 22); g.closePath(); g.fill(); g.lineWidth = 2; g.stroke(); }
    if (H.target) { const s = this.to(H.target); for (const [w, c] of [[8, C.ink], [4, C.gold]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(s.x, s.y, 19, 0, 7); g.stroke(); } g.fillStyle = C.ink; g.beginPath(); g.arc(s.x, s.y, 3, 0, 7); g.fill(); if (H.labels) { const a = this.to(H.start), b = G.green?.c && this.to(G.green.c); const side = (p, q) => { const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < 56) return null; let nx = (q.y - p.y) / d, ny = -(q.x - p.x) / d; if (nx < 0) { nx = -nx; ny = -ny; } return [(p.x + q.x) / 2 + nx * 38, (p.y + q.y) / 2 + ny * 38]; }, one = side(a, s), two = b && side(s, b); if (one) this.tag(g, H.labels[0], ...one, 21); else this.tag(g, H.labels[0], s.x + 52, s.y + 8, 21); if (b && H.labels[1]) two ? this.tag(g, H.labels[1], ...two, 21, C.gold, C.ink) : this.tag(g, H.labels[1], s.x + 52, s.y - 26, 21, C.gold, C.ink); } }
    if (H.me) { const s = this.to(H.me), r = (H.acc ?? 0) * this.ppm(); g.fillStyle = 'rgba(47,127,196,.22)'; g.beginPath(); g.arc(s.x, s.y, r, 0, 7); g.fill(); dot(H.me, '#2f7fc4', 6); }
  }
  tag(g, t, x, y, f = 18, bg = C.ink, fg = C.cream) { g.font = `700 ${f}px Body, sans-serif`; const w = g.measureText(t).width + 20, h = f + 8; x = Math.max(w / 2 + 4, Math.min(this.w - w / 2 - 4, x)); g.fillStyle = bg; g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, h / 2); g.fill(); if (bg !== C.ink) { g.strokeStyle = C.ink; g.lineWidth = 2; g.stroke(); } g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y + 1); }
}
