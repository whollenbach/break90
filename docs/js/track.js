// Works out, from GPS alone, where you stopped and which hole you are on. No taps and no guessing at clubs.
import { dist, local, inside } from './geo.js';
import { marksOn, land } from './shots.js';

export const STILL_MS = 10000, GLANCE_MS = 5000, SPREAD = 4, MAX_ACC = 15, APART = 20;

/** Watches fixes and reports one stop each time you stand still. */
export class Stops {
  constructor() { this.clear(); }
  clear() { this.f = []; this.told = null; }
  mean() { const n = this.f.length, s = this.f.reduce((a, p) => ({ lat: a.lat + p.lat, lon: a.lon + p.lon }), { lat: 0, lon: 0 }); return { lat: s.lat / n, lon: s.lon / n }; }
  /** Adds a fix. Returns where you stand once you have been still long enough, and only once per stop. */
  add(p) {
    if (p.acc > MAX_ACC) return null;
    if (this.f.length && p.t - this.f.at(-1).t > 30000) this.clear();
    this.f.push(p); if (this.f.length > 60) this.f.splice(1, 1);
    for (let c = this.mean(); this.f.some(q => dist(c, q) > SPREAD); c = this.mean()) this.f.shift();
    if (this.told && dist(this.told, p) > SPREAD * 2) this.told = null;
    return this.take(STILL_MS);
  }
  take(ms) { if (this.told || this.f.length < 2 || this.f.at(-1).t - this.f[0].t < ms) return null; return this.told = this.mean(); }
}

/** Metres from a spot to the line of play. */
export function offLine(p, g) {
  const l = (g.line?.length > 1 ? g.line : [g.tee, g.green.c]).filter(Boolean).map(q => local(p, q)); if (l.length < 2) return dist(p, g.green.c);
  return Math.min(...l.slice(1).map((b, i) => { const a = l[i], dx = b.x - a.x, dy = b.y - a.y, k = dx * dx + dy * dy, t = k ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / k)) : 0; return Math.hypot(a.x + dx * t, a.y + dy * t); }));
}
export const onGreen = (p, g) => !!g?.green?.c && (g.green.poly?.length > 2 && inside(p, g.green.poly) || dist(p, g.green.c) < 12);

/** Turns a stop into a shot when it makes sense on this hole. Returns the shot length, 0 for a new start on the tee, or null. */
export function addStop(r, hole, p, g) {
  if (!g?.green?.c || r.holes[hole].score != null || offLine(p, g) > 80) return null;
  const on = marksOn(r, hole), last = on.at(-1), toGreen = dist(p, g.green.c);
  if (!last && g.tee && dist(p, g.tee) < 40) { (r.marks ??= []).push({ hole, club: null, p: { lat: p.lat, lon: p.lon }, auto: true }); return 0; }
  if (!last && !g.tee) return null;
  const was = last?.p ?? g.tee, m = dist(was, p);
  if (m < APART || onGreen(was, g) || toGreen > dist(was, g.green.c) - 5 && !onGreen(p, g)) return null;
  land(r, hole, p, last?.club ?? null, g.tee); marksOn(r, hole).at(-1).auto = true; return m;
}

/** True when you have left this hole and reached the next tee. */
export function atNextTee(p, g, next, { scored, holed, slept, still }) {
  if (!next?.tee || p.acc > 20) return false; const d = dist(p, next.tee);
  if (scored) return d < 30; if (holed) return d < 25 && !onGreen(p, g);
  return !!(slept && still && d < 20 && !onGreen(p, g) && offLine(p, next) < 20);
}
