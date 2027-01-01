import test from 'node:test'; import assert from 'node:assert/strict';
import { strokes, points, board, newPlayer, validPlayers } from '../docs/js/friends.js'; import { land, drop, legs, derive } from '../docs/js/shots.js';
import { plays } from '../docs/js/wind.js'; import { advice } from '../docs/js/advice.js'; import { BUILTIN, builtinGeo } from '../docs/js/courses.js'; import { dist, along, inside, greenDistances } from '../docs/js/geo.js'; import * as S from '../docs/js/scoring.js'; import { summary } from '../docs/js/stats.js';
const C = BUILTIN[0], hole = o => ({ ...S.blankHole(), ...o }), round = (f, o = {}) => ({ id: 'a', date: '2027-01-01', courseId: C.id, par: C.par, si: C.si, holes: C.par.map((p, i) => hole(f(p, i))), ...o });
test('handicap strokes and Stableford', () => {
  for (const h of [0, 7, 18, 23, 36, 54, -3]) assert.equal(C.si.reduce((a, s) => a + strokes(h, s), 0), h);
  assert.equal(strokes(7, 7), 1); assert.equal(strokes(7, 8), 0); assert.equal(strokes(-2, 18), -1); assert.equal(strokes(null, 1), 0);
  assert.deepEqual([[4, 4, 0], [5, 4, 1], [3, 4, 0], [8, 4, 1], [2, 5, 0]].map(a => points(...a)), [2, 2, 3, 0, 5]);
  const r = round(p => ({ score: p + 1 }), { hcp: 18, players: [newPlayer('A', 0)] }); r.players[0].scores = [...C.par]; const [me, a] = board(r); assert.equal(me.points, 36); assert.equal(me.net, 71); assert.equal(a.points, 36); assert.equal(a.gross, 71);
});
test('friends never change your own stats', () => { const a = round(p => ({ score: p + 1, putts: 2, around: 0, pen: { drop: 0, ob: 0, other: 0 } })), b = structuredClone(a); b.players = [{ name: 'X', hcp: null, scores: Array(18).fill(12) }]; const k = r => { const { H, ...s } = summary([r]); return s; }; assert.deepEqual(k(a), k(b)); assert.deepEqual(S.roundTotals(a), S.roundTotals(b)); assert.ok(validPlayers(b.players)); assert.ok(!validPlayers([{ name: 'X', scores: [1] }])); });
test('shots: add, delete in the middle, lengths', () => {
  const g = builtinGeo('umhlali')[4], r = {}, p = [.4, .7, .95].map(t => along(g.tee, g.green.c, t)); land(r, 4, p[0], 'Driver', g.tee); land(r, 4, p[1], '5 iron', g.tee); land(r, 4, p[2], 'PW', g.tee);
  assert.deepEqual(r.shots.map(s => s.club), ['Driver', '5 iron', 'PW']); assert.equal(r.shots[0].m, Math.round(dist(g.tee, p[0]))); assert.ok(Math.abs(legs(r, 4, g.green.c)[2].left - dist(p[2], g.green.c)) < 1e-9);
  drop(r, 4, 1); assert.deepEqual(r.shots.map(s => s.club), ['Driver', 'PW']); assert.equal(r.shots[1].m, Math.round(dist(p[0], p[2]))); drop(r, 4, 1); drop(r, 4, 0); assert.equal(r.marks.length, 0); assert.deepEqual(derive(r), []);
});
test('wind', () => { const w = { kmh: 16.09, from: 0 }; assert.equal(Math.round(plays(150, 0, w).m), 165); assert.equal(plays(150, 0, w).word, 'into you'); assert.equal(Math.round(plays(150, Math.PI, w).m), 143); assert.equal(plays(150, Math.PI, w).word, 'behind you'); assert.equal(plays(150, Math.PI / 2, w).word, 'from the left'); assert.equal(plays(150, -Math.PI / 2, w).word, 'from the right'); });
test('built in holes agree with the card', () => {
  for (const id of ['umhlali', 'simbithi', 'zimbali-cc']) { const c = BUILTIN.find(x => x.id === id), G = builtinGeo(id); assert.equal(Object.keys(G).length, 18);
    for (let i = 0; i < 18; i++) { const g = G[i], len = g.line.slice(1).reduce((s, p, k) => s + dist(g.line[k], p), 0), w = c.tees[1].len[i], d = greenDistances(g.tee, g.green); assert.ok(Math.abs(len - w) <= (id === 'umhlali' && (i === 1 || i === 4) ? 5 : Math.max(12, w * .09)), `${id} ${i + 1}: map ${Math.round(len)}, card ${w}`); assert.ok(inside(g.green.c, g.green.poly), id + i); assert.ok(d.f < d.c && d.c < d.b && d.b - d.f > 8 && d.b - d.f < 50, `${id} ${i + 1}`); } }
  assert.deepEqual(builtinGeo('zimbali-lakes'), {});
});
test('advice quotes real numbers and stays quiet without evidence', () => {
  const r = round((p, i) => ({ score: p + 1, putts: i < 5 ? 3 : 2, around: 0, tee: p > 3 ? 'R' : null, app: 'S', pen: { drop: 0, ob: 0, other: 0 } })), a = advice([r], 89); assert.ok(a.length && a.length <= 3); assert.ok(a.some(x => /18 of 18 missed approaches finished short/.test(x.why))); assert.ok(a.some(x => /went right/.test(x.why)) || a.some(x => /three putted 5 of 18/.test(x.why)));
  assert.deepEqual(advice([round(() => ({}))], 89), []); assert.deepEqual(advice([round(p => ({ score: p, putts: 2, around: 0, tee: p > 3 ? 'hit' : null, app: 'hit', pen: { drop: 0, ob: 0, other: 0 } }))], 89), []);
});
