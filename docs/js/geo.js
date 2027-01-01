// All distances come from coordinates on the WGS84 ellipsoid, never from screen pixels.
const R = Math.PI / 180, A = 6378137, F = 1 / 298.257223563, B = A * (1 - F);

/** Ground distance in metres between {lat,lon} points (Vincenty inverse). */
export function dist(p, q) {
  if (!p || !q) return null;
  if (p.lat === q.lat && p.lon === q.lon) return 0;
  const L = (q.lon - p.lon) * R;
  const U1 = Math.atan((1 - F) * Math.tan(p.lat * R)), U2 = Math.atan((1 - F) * Math.tan(q.lat * R));
  const s1 = Math.sin(U1), c1 = Math.cos(U1), s2 = Math.sin(U2), c2 = Math.cos(U2);
  let lam = L, prev, it = 0, sinS, cosS, sig, cos2a, cos2m;
  do {
    const sl = Math.sin(lam), cl = Math.cos(lam);
    sinS = Math.hypot(c2 * sl, c1 * s2 - s1 * c2 * cl);
    if (sinS === 0) return 0;
    cosS = s1 * s2 + c1 * c2 * cl;
    sig = Math.atan2(sinS, cosS);
    const sina = c1 * c2 * sl / sinS;
    cos2a = 1 - sina * sina;
    cos2m = cos2a ? cosS - 2 * s1 * s2 / cos2a : 0;
    const C = F / 16 * cos2a * (4 + F * (4 - 3 * cos2a));
    prev = lam;
    lam = L + (1 - C) * F * sina * (sig + C * sinS * (cos2m + C * cosS * (2 * cos2m ** 2 - 1)));
  } while (Math.abs(lam - prev) > 1e-12 && ++it < 100);
  const u2 = cos2a * (A * A - B * B) / (B * B);
  const a = 1 + u2 / 16384 * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const b = u2 / 1024 * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const ds = b * sinS * (cos2m + b / 4 * (cosS * (2 * cos2m ** 2 - 1) - b / 6 * cos2m * (4 * sinS ** 2 - 3) * (4 * cos2m ** 2 - 3)));
  return B * a * (sig - ds);
}

/** Local flat coordinates in metres east / north of an origin. Good to centimetres over one hole. */
export function local(o, p) {
  const la = o.lat * R, e2 = F * (2 - F), w = 1 - e2 * Math.sin(la) ** 2;
  return { x: (p.lon - o.lon) * R * A * Math.cos(la) / Math.sqrt(w), y: (p.lat - o.lat) * R * A * (1 - e2) / w ** 1.5 };
}
export function bearing(p, q) { const v = local(p, q); return Math.atan2(v.x, v.y); }
export function along(p, q, t) { return { lat: p.lat + (q.lat - p.lat) * t, lon: p.lon + (q.lon - p.lon) * t }; }

export function inside(pt, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.lat > pt.lat !== b.lat > pt.lat && pt.lon < (b.lon - a.lon) * (pt.lat - a.lat) / (b.lat - a.lat) + a.lon) c = !c;
  }
  return c;
}
export function centroid(poly) {
  const o = poly[0]; let s = 0, x = 0, y = 0;
  const v = poly.map(p => ({ x: p.lon - o.lon, y: p.lat - o.lat }));
  for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
    const k = v[j].x * v[i].y - v[i].x * v[j].y; s += k; x += (v[j].x + v[i].x) * k; y += (v[j].y + v[i].y) * k;
  }
  if (!s) return { ...o };
  return { lat: o.lat + y / (3 * s), lon: o.lon + x / (3 * s) };
}

/** Front, centre and back of the green on the line you are playing in on. */
export function greenDistances(from, green) {
  if (!from || !green?.c) return { f: null, c: null, b: null };
  const c = dist(from, green.c);
  if (green.poly?.length > 2) {
    const g = local(from, green.c), len = Math.hypot(g.x, g.y), hits = [];
    if (len > 0.5) {
      const ux = g.x / len, uy = g.y / len, v = green.poly.map(p => local(from, p));
      for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
        const a = v[j], b = v[i], ca = ux * a.y - uy * a.x, cb = ux * b.y - uy * b.x;
        if ((ca > 0) !== (cb > 0)) { const t = ca / (ca - cb); const s = ux * (a.x + (b.x - a.x) * t) + uy * (a.y + (b.y - a.y) * t); hits.push(s); }
      }
    }
    if (hits.length > 1) return { f: Math.max(0, Math.min(...hits)), c, b: Math.max(...hits) };
  }
  return { f: dist(from, green.f), c, b: dist(from, green.b) };
}

/** Hazards between you and the green: where each starts and what it takes to carry it. */
export function hazardsAhead(from, green, hazards = []) {
  if (!from || !green) return [];
  const g = local(from, green), len = Math.hypot(g.x, g.y); if (len < 5) return [];
  const out = [];
  for (const h of hazards) {
    const pts = h.poly?.length ? h.poly : [h.p], v = pts.map(p => local(from, p));
    const fwd = v.map(a => (a.x * g.x + a.y * g.y) / len), side = v.map(a => (a.x * g.y - a.y * g.x) / len);
    const mid = side.reduce((a, b) => a + b, 0) / side.length, near = Math.min(...side.map(Math.abs));
    const crosses = Math.min(...side) < 0 && Math.max(...side) > 0;
    if (Math.max(...fwd) < 5 || Math.min(...fwd) > len + 25 || (!crosses && near > 45)) continue;
    const d = pts.map(p => dist(from, p));
    out.push({ kind: h.kind, side: crosses ? 'across' : mid < 0 ? 'left' : 'right', near: Math.min(...d), far: Math.max(...d) });
  }
  return out.sort((a, b) => a.near - b.near);
}
export const YD = 0.9144;
export const show = (m, units) => m == null ? '–' : String(Math.round(units === 'yd' ? m / YD : m));
