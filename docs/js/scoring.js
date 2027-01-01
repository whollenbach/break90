export const blankHole = () => ({ score: null, putts: null, tee: null, club: null, app: null, around: null, sand: null, pen: null, putt1: null, gir: null, note: '' });
export const penStrokes = p => p ? p.drop + p.ob + p.other : null;
const sum = a => a.reduce((x, y) => x + y, 0);
export { sum };

/** Green in regulation: your own answer wins, otherwise worked out. Null when unknown. */
export function gir(h, par) {
  if (h.gir != null) return h.gir;
  if (h.score == null || h.putts == null) return null;
  return h.score - h.putts <= par - 2;
}
export function check(h) {
  if (h.score == null) return null;
  const used = (h.putts ?? 0) + (h.around ?? 0) + (penStrokes(h.pen) ?? 0);
  if (h.score === 1 ? used > 0 : used + 1 > h.score) return `Putts, chips and penalties add up to ${used}, which doesn't fit a score of ${h.score}.`;
  return null;
}

/**
 * Splits a hole's score against par into four areas. They always add up to score minus par.
 * Returns null when a field is blank, so a blank never counts as zero.
 */
export function split(h, par) {
  if (h.score == null || h.putts == null || h.around == null || !h.pen || check(h)) return null;
  const { drop, ob, other } = h.pen, full = h.score - h.putts - h.around - penStrokes(h.pen);
  return {
    tee: drop + 2 * ob,                       // lost ball or OB costs the penalty and the shot itself
    approach: full - (par - 2) + Math.min(1, h.around) - ob + other,
    short: Math.max(0, h.around - 1),
    putting: h.putts - 2
  };
}

/** Target for a course: one better than bogey golf when the goal is 89 on a par 72. */
export const targetFor = (par, goal = 89) => par >= 68 ? goal : par + goal - 72;

/** Personal par per hole. Extra shots go to the hardest holes first and add up to the target. */
export function personalPar(par, si, target) {
  const extra = target - sum(par), k = par.length, base = Math.floor(extra / k), rest = extra - base * k;
  const order = si.map((s, i) => [s ?? 99, i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const out = par.map(p => p + base);
  order.slice(0, rest).forEach(([, i]) => out[i]++);
  return out;
}
export function roundTotals(r) {
  if (r.kind === 'totals') return { ...r.totals, holes: 18, par: r.parTotal, full: true, over: r.totals.score - r.parTotal };
  const idx = r.holes.map((h, i) => i).filter(i => r.holes[i].score != null);
  const score = sum(idx.map(i => r.holes[i].score)), par = sum(idx.map(i => r.par[i]));
  return { score, par, over: score - par, holes: idx.length, full: idx.length === 18 };
}
export const planDelta = (r, plan) => sum(r.holes.map((h, i) => h.score == null ? 0 : h.score - plan[i]));
export const nines = r => r.kind === 'totals' ? [] : [[0, 9], [9, 18]].map(([a, b]) => r.holes.slice(a, b)).filter(x => x.every(h => h.score != null)).map(x => sum(x.map(h => h.score)));

/** World Handicap System estimate: net double bogey cap, best of the last 20. */
export function handicap(rounds) {
  const diffs = []; let index = null;
  const table = k => k < 3 ? null : k === 3 ? [1, -2] : k === 4 ? [1, -1] : k === 5 ? [1, 0] : k === 6 ? [2, -1] : k < 9 ? [2, 0] : k < 12 ? [3, 0] : k < 15 ? [4, 0] : k < 17 ? [5, 0] : k < 19 ? [6, 0] : k === 19 ? [7, 0] : [8, 0];
  for (const r of [...rounds].sort((a, b) => a.date < b.date ? -1 : 1)) {
    if (r.kind === 'totals' || !r.cr || !r.slope || !roundTotals(r).full) continue;
    const ch = index == null ? null : Math.round(index * r.slope / 113 + r.cr - sum(r.par));
    const ags = sum(r.holes.map((h, i) => {
      const str = ch == null ? 3 : Math.floor(ch / 18) + ((((ch % 18) + 18) % 18) >= r.si[i] ? 1 : 0);
      return Math.min(h.score, r.par[i] + 2 + str);
    }));
    diffs.push(Math.round(113 / r.slope * (ags - r.cr) * 10) / 10);
    const last = diffs.slice(-20), t = table(last.length);
    if (t) index = Math.min(54, Math.round((sum([...last].sort((a, b) => a - b).slice(0, t[0])) / t[0] + t[1]) * 10) / 10);
  }
  return { index, count: diffs.length };
}
