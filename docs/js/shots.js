// Each mark is a place the ball came to rest. `club` is the club hit from there.
import { dist } from './geo.js';
export const marksOn = (r, hole) => (r.marks ?? []).filter(m => m.hole === hole);
/** One entry per shot on a hole: club, length, and what was left to the middle of the green. */
export const legs = (r, hole, green) => marksOn(r, hole).slice(1).map((m, i) => { const a = marksOn(r, hole)[i]; return { from: a, to: m, club: a.club || null, m: dist(a.p, m.p), left: green ? dist(m.p, green) : null }; });
/** Shots with a club, used for your club distances. */
export const derive = r => Array.from({ length: 18 }, (_, h) => legs(r, h).filter(l => l.club && l.club !== 'Putter' && l.m >= 5).map(l => ({ club: l.club, m: Math.round(l.m), hole: h }))).flat();
/** Records where a ball landed. The first shot of a hole starts at the tee. */
export function land(r, hole, p, club, tee) {
  r.marks ??= []; if (!marksOn(r, hole).length && tee) r.marks.push({ hole, club: null, p: { lat: tee.lat, lon: tee.lon } });
  const prev = marksOn(r, hole).at(-1); if (prev) prev.club = club; r.marks.push({ hole, club: null, p: { lat: p.lat, lon: p.lon } }); r.shots = derive(r);
}
/** Removes shot i (from 0). The next shot then starts where this one did. */
export function drop(r, hole, i) {
  const on = marksOn(r, hole), a = on[i], b = on[i + 1]; if (!b) return; a.club = b.club; r.marks.splice(r.marks.indexOf(b), 1);
  if (marksOn(r, hole).length === 1) r.marks.splice(r.marks.indexOf(a), 1); r.shots = derive(r);
}
