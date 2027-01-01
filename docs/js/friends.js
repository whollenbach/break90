// Scores for the people you play with. Nothing here is read by your own stats.
import { sum } from './scoring.js';
/** Strokes given on a hole by stroke index. Plus handicaps give strokes back on the easiest holes. */
export const strokes = (hcp, si) => { if (!Number.isInteger(hcp) || !si) return 0; if (hcp >= 0) return Math.floor(hcp / 18) + (hcp % 18 >= si ? 1 : 0); return -(Math.floor(-hcp / 18) + (-hcp % 18 >= 19 - si ? 1 : 0)); };
export const points = (score, par, got) => score == null ? 0 : Math.max(0, par + 2 - (score - got));
export function board(r, me = 'You') {
  const all = [{ name: me, me: true, hcp: r.hcp ?? null, scores: r.holes.map(h => h.score) }, ...(r.players ?? [])];
  return all.map(p => {
    const idx = r.par.map((_, i) => i).filter(i => p.scores[i] != null), has = Number.isInteger(p.hcp), gross = sum(idx.map(i => p.scores[i]));
    return { name: p.name, me: !!p.me, hcp: p.hcp, scores: p.scores, holes: idx.length, gross, over: gross - sum(idx.map(i => r.par[i])), net: has ? gross - sum(idx.map(i => strokes(p.hcp, r.si[i]))) : null, points: has ? sum(idx.map(i => points(p.scores[i], r.par[i], strokes(p.hcp, r.si[i])))) : null };
  });
}
export const newPlayer = (name, hcp) => ({ name, hcp: Number.isInteger(hcp) ? hcp : null, scores: Array(18).fill(null) });
export const validPlayers = p => p == null || (Array.isArray(p) && p.length <= 7 && p.every(x => typeof x?.name === 'string' && (x.hcp == null || (Number.isInteger(x.hcp) && Math.abs(x.hcp) <= 54)) && x.scores?.length === 18 && x.scores.every(s => s == null || (Number.isInteger(s) && s >= 1 && s <= 30))));
