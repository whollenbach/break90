import { gir, split, sum, roundTotals, nines, penStrokes, targetFor } from './scoring.js';
export const AREAS = { tee: 'Tee shots', approach: 'Approach play', short: 'Short game', putting: 'Putting' };
const pct = (a, b) => b ? a / b * 100 : null;
const per18 = (a, b) => b ? a / b * 18 : null;

export function summary(rounds, goal = 89) {
  const det = rounds.filter(r => r.kind !== 'totals');
  const H = det.flatMap(r => r.holes.map((h, i) => ({ h, par: r.par[i], si: r.si[i], i, r }))).filter(x => x.h.score != null);
  const w = f => H.filter(f);
  const putts = w(x => x.h.putts != null), girs = w(x => gir(x.h, x.par) != null), tee = w(x => x.par > 3 && x.h.tee), app = w(x => x.h.app);
  const around = w(x => x.h.around > 0 && x.h.putts != null && gir(x.h, x.par) === false), ud = around.filter(x => x.h.around === 1 && x.h.putts <= 1);
  const sand = around.filter(x => x.h.sand > 0), pens = w(x => x.h.pen), splits = H.map(x => split(x.h, x.par)).filter(Boolean);
  const dirs = (list, k) => Object.fromEntries(['hit', 'L', 'R', 'S', 'X'].map(d => [d, list.filter(x => x.h[k] === d).length]));
  const extra = goal - 72, budget = { tee: 1, approach: extra - 1, short: 2, putting: -2 };
  const loss = splits.length ? Object.fromEntries(Object.keys(AREAS).map(k => [k, per18(sum(splits.map(s => s[k])), splits.length) - budget[k]])) : null;
  return {
    holes: H.length, detailed: splits.length, loss, budget,
    fir: pct(tee.filter(x => x.h.tee === 'hit').length, tee.length), firN: tee.length,
    gir: pct(girs.filter(x => gir(x.h, x.par)).length, girs.length), girN: girs.length,
    putts: per18(sum(putts.map(x => x.h.putts)), putts.length), puttN: putts.length,
    three: pct(putts.filter(x => x.h.putts >= 3).length, putts.length),
    upDown: pct(ud.length, around.length), upDownN: around.length,
    sand: pct(sand.filter(x => x.h.around === 1 && x.h.putts <= 1).length, sand.length), sandN: sand.length,
    pens: per18(sum(pens.map(x => penStrokes(x.h.pen))), pens.length), penN: pens.length,
    doubles: per18(H.filter(x => x.h.score >= x.par + 2).length, H.length),
    teeDirs: dirs(tee, 'tee'), appDirs: dirs(app, 'app'), teeN: tee.length, appN: app.length,
    penTee: sum(pens.map(x => x.h.pen.drop + x.h.pen.ob)), penAll: sum(pens.map(x => penStrokes(x.h.pen))), H
  };
}

/** Names the one area costing most against the goal, with the evidence. Needs 54 fully recorded holes. */
export function focus(rounds, goal) {
  const s = summary(rounds, goal);
  if (s.detailed < 54) return { ready: false, have: s.detailed, need: 54 };
  const area = Object.keys(s.loss).sort((a, b) => s.loss[b] - s.loss[a])[0], lost = s.loss[area];
  const base = { ready: true, early: s.detailed < 90, area, lost, s };
  const worst = (d, keys) => keys.sort((a, b) => d[b] - d[a])[0], W = { L: 'left', R: 'right', S: 'short', X: 'long' };
  if (area === 'tee') return { ...base, drill: 'penalty', why: `${s.penTee} of your ${s.penAll} penalty strokes came from the tee.` };
  if (area === 'approach') {
    const m = s.appN - s.appDirs.hit, k = worst(s.appDirs, ['L', 'R', 'S', 'X']);
    const t = s.teeN - s.teeDirs.hit, tk = worst(s.teeDirs, ['L', 'R']);
    if (t >= 10 && s.teeDirs[tk] / t >= .65 && s.fir < 40) return { ...base, drill: 'start', why: `You hit ${Math.round(s.fir)}% of fairways, and ${s.teeDirs[tk]} of ${t} misses went ${W[tk]}. That leaves harder approach shots.` };
    if (!m) return { ...base, drill: 'contact', why: `You hit ${Math.round(s.gir ?? 0)}% of greens in regulation.` };
    return { ...base, drill: k === 'S' ? 'club' : 'contact', why: `${s.appDirs[k]} of your ${m} missed approaches finished ${W[k]}.` };
  }
  if (area === 'short') { const x = s.H.filter(x => x.h.around >= 2).length; return { ...base, drill: s.sandN >= 5 && s.sand < 15 ? 'bunker' : 'chip', why: `You needed two or more shots around the green on ${x} of ${s.holes} holes.` }; }
  const three = s.H.filter(x => x.h.putts >= 3), known = three.filter(x => x.h.putt1 != null), long = known.filter(x => x.h.putt1 >= 6);
  const short = known.length >= 3 && long.length < known.length / 2;
  return { ...base, drill: short ? 'short' : 'pace', why: `You three putted ${three.length} of ${s.puttN} holes${known.length >= 3 ? `, and ${long.length} of ${known.length} started from 6 m or more` : ''}.` };
}

export function holeTable(rounds, courseId) {
  const rs = rounds.filter(r => r.courseId === courseId && r.kind !== 'totals'), out = [];
  for (let i = 0; i < 18; i++) {
    const v = rs.filter(r => r.holes[i].score != null).map(r => r.holes[i].score - r.par[i]);
    if (v.length) out.push({ i, par: rs[0].par[i], n: v.length, avg: sum(v) / v.length, best: Math.min(...v) });
  }
  return out.sort((a, b) => b.avg - a.avg);
}

export function milestones(rounds, goal = 89) {
  const full = rounds.filter(r => roundTotals(r).full && (r.kind === 'totals' ? r.parTotal : sum(r.par)) >= 68).sort((a, b) => a.date < b.date ? -1 : 1);
  const all = (f, g) => full.some(r => r.kind !== 'totals' && r.holes.every(f) && g(r));
  let run = 0, three = false;
  for (const r of full) { run = roundTotals(r).score < 95 ? run + 1 : 0; if (run >= 3) three = true; }
  return [
    { id: 'nine', name: 'A nine of 44 or better', done: full.some(r => nines(r).some(x => x <= 44)) },
    { id: 'pen', name: 'One penalty or fewer', done: all(h => h.pen, r => sum(r.holes.map(h => penStrokes(h.pen))) <= 1) },
    { id: 'dbl', name: 'Three doubles or fewer', done: all(() => true, r => r.holes.filter((h, i) => h.score >= r.par[i] + 2).length <= 3) },
    { id: 'putt', name: 'No three putts', done: all(h => h.putts != null && h.putts < 3, () => true) },
    { id: 'run', name: 'Three in a row under 95', done: three },
    { id: 'goal', name: `${goal} or better`, done: full.some(r => roundTotals(r).score <= goal) }
  ];
}
export function best(rounds, manual) {
  const v = rounds.filter(r => roundTotals(r).full && (r.kind === 'totals' ? r.parTotal : sum(r.par)) >= 68).map(r => roundTotals(r).score);
  if (manual) v.push(manual);
  return v.length ? Math.min(...v) : null;
}
/** Median of recorded shots per club; your own typed distance is used until there are three. */
export function clubDistances(rounds, typed = {}) {
  const by = {};
  for (const r of rounds) for (const s of r.shots ?? []) if (s.m >= 5) (by[s.club] ??= []).push(s.m);
  const out = {};
  for (const c of new Set([...Object.keys(by), ...Object.keys(typed)])) {
    const v = (by[c] ?? []).sort((a, b) => a - b), k = v.length;
    if (k >= 3) out[c] = { m: k % 2 ? v[(k - 1) / 2] : (v[k / 2 - 1] + v[k / 2]) / 2, n: k };
    else if (typed[c]) out[c] = { m: typed[c], n: k, typed: true };
  }
  return out;
}
export const suggestClub = (m, clubs) => Object.entries(clubs).filter(([c]) => c !== 'Putter').sort((a, b) => Math.abs(a[1].m - m) - Math.abs(b[1].m - m)).find(([, v]) => Math.abs(v.m - m) <= 15)?.[0] ?? null;
export { targetFor };
