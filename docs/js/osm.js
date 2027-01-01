// Course shapes from OpenStreetMap, fetched by the phone. © OpenStreetMap contributors, ODbL.
import { dist, centroid, inside, along } from './geo.js';
const HOSTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
async function ask(q) {
  let err;
  for (const h of HOSTS) try {
    const r = await fetch(h, { method: 'POST', body: new URLSearchParams({ data: q }), signal: AbortSignal.timeout(35000) });
    if (r.ok) return (await r.json()).elements; err = new Error('The map service is busy (' + r.status + ').');
  } catch (e) { err = e; }
  throw err;
}
const bb = b => `${b.s},${b.w},${b.n},${b.e}`;
export const findCourses = async box => (await ask(`[out:json][timeout:25];nwr["leisure"="golf_course"](${bb(box)});out tags bb center;`))
  .map(e => ({ type: e.type, id: e.id, name: e.tags?.name ?? 'Unnamed golf course', center: e.center ?? { lat: e.lat, lon: e.lon }, box: e.bounds && { s: e.bounds.minlat, w: e.bounds.minlon, n: e.bounds.maxlat, e: e.bounds.maxlon } }));
export async function searchPlace(text) {
  const r = await fetch('https://nominatim.openstreetmap.org/search?' + new URLSearchParams({ q: text, format: 'json', limit: 1 }));
  if (!r.ok) throw new Error('Search is not available right now.');
  const [p] = await r.json(); if (!p) return null;
  const la = +p.lat, lo = +p.lon; return { s: la - .06, n: la + .06, w: lo - .07, e: lo + .07 };
}
export async function loadHoles(found, course) {
  const box = bb(found.box);
  const els = await ask(`[out:json][timeout:30];(${found.type === 'node' ? '' : `${found.type}(${found.id});`}way["golf"](${box});way["natural"="water"](${box}););out geom;`);
  return parse(els, found, course);
}
const pts = e => (e.geometry ?? []).filter(Boolean).map(g => ({ lat: g.lat, lon: g.lon }));
const length = l => l.slice(1).reduce((s, p, i) => s + dist(l[i], p), 0);

/** Turns OpenStreetMap shapes into holes. Exported for tests. */
export function parse(els, found, course) {
  const self = els.find(e => e.type === found.type && e.id === found.id);
  const rings = !self ? [] : self.type === 'way' ? [pts(self)] : (self.members ?? []).filter(m => m.role !== 'inner').map(pts).filter(r => r.length > 3 && dist(r[0], r.at(-1)) < 1);
  const on = p => !rings.length || rings.some(r => inside(p, r));
  const ways = els.filter(e => e.type === 'way' && e !== self), kind = k => ways.filter(e => e.tags?.golf === k).map(e => ({ poly: pts(e), tags: e.tags })).filter(x => x.poly.length > 2);
  const greens = kind('green'), fair = kind('fairway');
  const haz = [...kind('bunker').map(x => ({ kind: 'bunker', poly: x.poly })), ...[...kind('water_hazard'), ...kind('lateral_water_hazard'), ...ways.filter(e => e.tags?.natural === 'water' && !e.tags?.golf).map(e => ({ poly: pts(e) })).filter(x => x.poly.length > 2)].map(x => ({ kind: 'water', poly: x.poly }))];
  const lines = ways.filter(e => e.tags?.golf === 'hole').map(e => ({ tags: e.tags, line: pts(e) })).filter(x => x.line.length > 1 && on(along(x.line[0], x.line.at(-1), .5)));
  const geo = {}, longest = course.tees[0].len;
  for (let i = 0; i < 18; i++) {
    const c = lines.filter(x => parseInt(x.tags.ref) === i + 1); if (!c.length) continue;
    if (longest[i]) c.sort((a, b) => Math.abs(length(a.line) - longest[i]) - Math.abs(length(b.line) - longest[i]));
    const { line, tags } = c[0], end = line.at(-1);
    const g = greens.map(x => ({ ...x, d: inside(end, x.poly) ? 0 : dist(end, centroid(x.poly)) })).sort((a, b) => a.d - b.d)[0];
    const near = p => line.some((q, k) => k && [0, .25, .5, .75, 1].some(t => dist(p, along(line[k - 1], q, t)) < 90));
    const poly = g && g.d < 30 ? g.poly : null;
    geo[i] = { tee: line[0], line, green: { c: poly ? centroid(poly) : end, poly }, src: 'osm',
      fair: fair.filter(f => near(centroid(f.poly))).map(f => f.poly), haz: haz.filter(h => h.poly.some(near)),
      par: parseInt(tags.par) || null, si: parseInt(tags.handicap) || null, dup: c.length > 1 };
  }
  return geo;
}
/** Compares the mapped hole with the card, to catch a wrong hole or a badly placed green. */
export function holeWarning(geo, cardMax, cardMin) {
  if (!geo?.tee || !geo.green?.c || !cardMax) return null;
  const line = geo.line?.length > 1 ? geo.line : [geo.tee, geo.green.c], L = length(line);
  if (L > cardMax * 1.12 + 15 || L < (cardMin ?? cardMax) * .88 - 15) return `The map makes this hole ${Math.round(L)} m, but the card says ${cardMin && cardMin !== cardMax ? cardMin + ' to ' : ''}${cardMax} m. Check the tee and green.`;
  return null;
}
