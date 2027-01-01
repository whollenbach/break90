import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs';
import * as G from '../docs/js/geo.js'; import * as S from '../docs/js/scoring.js'; import * as T from '../docs/js/stats.js'; import { BUILTIN } from '../docs/js/courses.js'; import { parse, holeWarning } from '../docs/js/osm.js';
const near = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);
const ref = JSON.parse(fs.readFileSync(new URL('./geodesic-reference.json', import.meta.url)));
test('distances match GeographicLib', () => { let w = 0; for (const [a, b, c, d, m] of ref) w = Math.max(w, Math.abs(G.dist({ lat: a, lon: b }, { lat: c, lon: d }) - m)); console.log('worst error m', w); assert.ok(w < .001); });
test('flat hole coordinates agree with geodesic', () => { for (const [a, b, c, d, m] of ref) { const v = G.local({ lat: a, lon: b }, { lat: c, lon: d }); near(Math.hypot(v.x, v.y), m, .1); } });
const O = { lat: -29.5, lon: 31.2 }, at = (x, y) => { const k = G.local(O, { lat: O.lat + .001, lon: O.lon + .001 }); return { lat: O.lat + y / k.y * .001, lon: O.lon + x / k.x * .001 }; };
const sq = (x, y, r) => [at(x - r, y - r), at(x + r, y - r), at(x + r, y + r), at(x - r, y + r)];
test('green front, centre, back and hazards', () => {
  const g = G.greenDistances(O, { c: at(0, 150), poly: sq(0, 150, 12) }); near(g.f, 138, .2); near(g.c, 150, .1); near(g.b, 162, .2);
  const side = G.greenDistances(at(-100, 150), { c: at(0, 150), poly: sq(0, 150, 12) }); near(side.f, 88, .2);
  const z = G.hazardsAhead(O, at(0, 300), [{ kind: 'bunker', poly: sq(-20, 200, 5) }, { kind: 'water', poly: sq(0, 100, 10) }, { kind: 'bunker', poly: sq(0, -50, 5) }, { kind: 'bunker', poly: sq(90, 100, 5) }]);
  assert.deepEqual(z.map(h => h.kind + h.side), ['wateracross', 'bunkerleft']);
});
test('cards: totals, pars, indexes', () => {
  const tot = { umhlali: [71, 6499, 6169, 5811, 5319], simbithi: [60, 4256, 3993, 3642, 3405], 'zimbali-lakes': [72, 6583, 6093, 5502, 5038], 'zimbali-cc': [72, 7074, 6620, 6097, 5441] };
  for (const c of BUILTIN) { assert.equal(S.sum(c.par), tot[c.id][0]); assert.deepEqual([...c.si].sort((a, b) => a - b), Array.from({ length: 18 }, (_, i) => i + 1)); c.tees.forEach((t, k) => { assert.equal(t.len.length, 18); near(S.sum(t.len), tot[c.id][k + 1] * .9144, 9); }); }
  const h19 = { umhlali: '266 364 356 134 386 125 300 335 333 469 147 338 365 266 355 306 313 155', 'zimbali-cc': '330 280 434 373 145 420 320 320 164 314 142 475 332 126 316 318 380 386', simbithi: '105 108 313 123 163 111 249 153 154 152 142 434 149 360 174 93 76 340', 'zimbali-lakes': '416 301 532 159 339 375 177 500 339 265 394 258 485 176 306 483 165 349' };
  for (const c of BUILTIN) h19[c.id].split(' ').forEach((v, i) => { const t = c.tees[c.id === 'zimbali-lakes' ? 0 : 2]; if (Math.abs(t.len[i] - v) > 2) console.log('two-source mismatch', c.id, i + 1, t.len[i], v); });
});
const pen = (drop = 0, ob = 0, other = 0) => ({ drop, ob, other }), hole = o => ({ ...S.blankHole(), ...o });
const C = BUILTIN[3], mk = (fn, date = '2027-01-01', c = C) => ({ id: date, date, courseId: c.id, par: c.par, si: c.si, holes: c.par.map((p, i) => fn(p, i)) });
test('area split always adds up to score against par', () => {
  let n = 0;
  for (const p of [3, 4, 5]) for (let s = 1; s < 11; s++) for (let t = 0; t < 5; t++) for (let a = 0; a < 4; a++) for (let d = 0; d < 2; d++) for (let o = 0; o < 2; o++) { const x = S.split(hole({ score: s, putts: t, around: a, pen: pen(d, o) }), p); if (x) { n++; assert.equal(S.sum(Object.values(x)), s - p); } }
  assert.ok(n > 500);
});
test('blank is never zero; GIR; impossible entries', () => {
  assert.equal(S.gir(hole({ score: 4 }), 4), null); assert.equal(S.gir(hole({ score: 4, putts: 2 }), 4), true); assert.equal(S.gir(hole({ score: 4, putts: 1 }), 4), false); assert.equal(S.gir(hole({ score: 1, putts: 0 }), 3), true);
  assert.equal(S.split(hole({ score: 5, putts: 2 }), 4), null); assert.ok(S.check(hole({ score: 3, putts: 3 }))); assert.equal(S.check(hole({ score: 1, putts: 0 })), null);
  const s = T.summary([mk(p => hole({ score: p + 1 }))]); assert.equal(s.putts, null); assert.equal(s.fir, null); assert.equal(s.doubles, 0);
});
test('personal par adds up to target', () => { for (const c of BUILTIN) for (const g of [89, 87, 79, 95]) { const t = S.targetFor(S.sum(c.par), g); assert.equal(S.sum(S.personalPar(c.par, c.si, t)), t); } assert.equal(S.targetFor(60), 77); assert.equal(S.personalPar(C.par, C.si, 89)[1], 4); });
test('a worked round by hand', () => {
  // 4 pars (GIR, 2 putts), 11 bogeys (chip, 2 putts), 3 doubles (tee drop, chip, 2 putts) = 89 on par 72
  const r = mk((p, i) => i < 4 ? hole({ score: p, putts: 2, around: 0, pen: pen(), tee: p > 3 ? 'hit' : null, app: 'hit' }) : i < 15 ? hole({ score: p + 1, putts: 2, around: 1, pen: pen(), tee: p > 3 ? 'R' : null, app: 'S' }) : hole({ score: p + 2, putts: 2, around: 1, pen: pen(1), tee: 'R', app: 'S' }));
  const t = S.roundTotals(r); assert.equal(t.score, 89); assert.equal(t.over, 17); const s = T.summary([r]);
  near(s.gir, 4 / 18 * 100, 1e-9); assert.equal(s.putts, 36); assert.equal(s.pens, 3); assert.equal(s.doubles, 3); assert.equal(s.upDown, 0); assert.equal(s.appDirs.S, 14);
  near(S.sum(Object.values(s.loss)), 0, 1e-9); assert.equal(T.focus([r]).ready, false);
  const f = T.focus([r, { ...r, date: '2027-01-02' }, { ...r, date: '2027-01-03' }]); assert.equal(f.ready, true); assert.equal(f.early, true); assert.equal(f.area, 'tee'); near(f.lost, 2, 1e-9);
  const m = Object.fromEntries(T.milestones([r]).map(x => [x.id, x.done])); assert.deepEqual(m, { nine: true, pen: false, dbl: true, putt: true, run: false, goal: true });
});
test('short course rounds do not count for best score or milestones', () => { const r = mk(p => hole({ score: p + 1, putts: 2 }), '2027-02-01', BUILTIN[1]); assert.equal(T.best([r], 92), 92); assert.ok(T.milestones([r]).every(x => !x.done)); });
test('handicap by hand', () => {
  const r = d => ({ ...mk(p => hole({ score: p + 1 }), d), cr: 72, slope: 113 }); // 90 each, differential 18.0
  assert.equal(S.handicap([r('1'), r('2')]).index, null); assert.equal(S.handicap([r('1'), r('2'), r('3')]).index, 16); assert.equal(S.handicap([1, 2, 3, 4, 5].map(x => r('' + x))).index, 18);
});
test('club distances', () => { const rs = [{ shots: [{ club: '7i', m: 130 }, { club: '7i', m: 140 }, { club: '7i', m: 120 }] }]; const c = T.clubDistances(rs, { '8i': 120 }); assert.equal(c['7i'].m, 130); assert.equal(T.suggestClub(128, c), '7i'); assert.equal(T.suggestClub(250, c), null); });
test('OpenStreetMap shapes become holes, wrong course holes are ignored', () => {
  const g = l => l.map(p => ({ ...p })), way = (id, tags, l) => ({ type: 'way', id, tags, geometry: g(l) });
  const els = [way(1, { leisure: 'golf_course' }, sq(0, 300, 600)), way(2, { golf: 'hole', ref: '1', par: '4' }, [at(0, 0), at(0, 300)]), way(3, { golf: 'hole', ref: '1' }, [at(2000, 0), at(2000, 300)]), way(4, { golf: 'green' }, sq(0, 302, 10)), way(5, { golf: 'bunker' }, sq(15, 280, 4)), way(6, { natural: 'water' }, sq(500, 500, 5))];
  const h = parse(els, { type: 'way', id: 1 }, { tees: [{ len: [300] }] }); assert.equal(Object.keys(h).length, 1); near(G.dist(h[0].tee, h[0].green.c), 302, .2); assert.equal(h[0].haz.length, 1); assert.equal(h[0].dup, false);
  assert.equal(holeWarning(h[0], 300, 250), null); assert.ok(holeWarning(h[0], 500, 420));
});
