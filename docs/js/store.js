const KEY = 'break90.v1';
const fresh = () => ({ v: 1, settings: { units: 'm', goal: 89, best: null, key: '', theme: 'day', skin: 3, map: 'sat', hcp: null, clubs: {}, lastBackup: null, started: false }, courses: {}, rounds: [], live: null, drills: [], friends: [] });
import { validPlayers } from './friends.js';
export let db = load();
function load() {
  try { const d = JSON.parse(localStorage.getItem(KEY)); if (d?.v === 1) { const f = fresh(); return tidy({ ...f, ...d, settings: { ...f.settings, ...d.settings, ...(d.settings?.skin ? {} : { theme: 'day', map: 'sat', skin: 3 }) } }); } } catch (e) { /* unreadable: kept below */ }
  const raw = localStorage.getItem(KEY); if (raw) localStorage.setItem(KEY + '.unreadable', raw);
  return fresh();
}
/** The gap wedge used to be stored as GW. */
function tidy(d) {
  const c = d.settings.clubs; if (c.GW != null) { c.AW ??= c.GW; delete c.GW; }
  for (const r of [...d.rounds, ...(d.live ? [d.live] : [])]) for (const s of [...(r.shots ?? []), ...(r.marks ?? [])]) if (s.club === 'GW') s.club = 'AW';
  return d;
}
/** Returns false when the phone refused to save, so the screen can say so. */
export function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); return true; } catch (e) { return false; } }
export const backup = () => { const d = structuredClone(db); d.settings.key = ''; return JSON.stringify({ app: 'break90', made: new Date().toISOString(), ...d }, null, 1); };

const num = (v, lo, hi) => v == null || (Number.isInteger(v) && v >= lo && v <= hi);
export function validRound(r) {
  if (!r || typeof r.id !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(r.date)) return 'a round has no proper date or id';
  if (r.kind === 'totals') return Number.isInteger(r.totals?.score) && Number.isInteger(r.parTotal) && ['putts', 'gir', 'fir', 'pens'].every(k => num(r.totals[k], 0, 200)) ? null : `the round on ${r.date} has no total`;
  if (r.holes?.length !== 18 || r.par?.length !== 18 || r.si?.length !== 18) return `the round on ${r.date} doesn't have 18 holes`;
  if (!r.par.every(p => num(p, 3, 6) && p != null)) return `the round on ${r.date} has an odd par`;
  if (!r.si.every(p => num(p, 1, 18))) return `the round on ${r.date} has an odd stroke index`;
  if (!r.holes.every(h => h && num(h.score, 1, 30) && num(h.putts, 0, 15) && num(h.around, 0, 15))) return `the round on ${r.date} has an odd score`;
  if (!validPlayers(r.players)) return `the round on ${r.date} has an odd score for a friend`;
  if (r.marks != null && !(Array.isArray(r.marks) && r.marks.every(m => Number.isInteger(m?.hole) && Number.isFinite(m.p?.lat) && Number.isFinite(m.p?.lon)))) return `the round on ${r.date} has an odd shot position`;
  const s = r.holes.reduce((a, h) => a + (h.score ?? 0), 0);
  if (r.cardTotal != null && r.cardTotal !== s) return `the round on ${r.date} adds up to ${s}, but its card says ${r.cardTotal}`;
  return null;
}
/** Adds rounds from a file. Nothing is changed unless every round checks out. */
export function restore(text) {
  const d = JSON.parse(text); if (d.app !== 'break90' || !Array.isArray(d.rounds)) throw new Error("This file isn't a Break 90 backup.");
  for (const r of d.rounds) { const e = validRound(r); if (e) throw new Error('Nothing was loaded: ' + e + '.'); }
  const have = new Set(db.rounds.map(r => r.id)), add = d.rounds.filter(r => !have.has(r.id));
  db.rounds.push(...add);
  for (const [k, c] of Object.entries(d.courses ?? {})) db.courses[k] ??= c;
  if (d.settings) { db.settings.best ??= d.settings.best ?? null; db.settings.clubs = { ...d.settings.clubs, ...db.settings.clubs }; }
  tidy(db);
  for (const f of d.friends ?? []) if (typeof f?.name === 'string' && !db.friends.some(x => x.name === f.name)) db.friends.push({ name: f.name, hcp: Number.isInteger(f.hcp) ? f.hcp : null });
  const seen = new Set(db.drills.map(x => x.id)); db.drills.push(...(d.drills ?? []).filter(x => !seen.has(x.id)));
  return { added: add.length, skipped: d.rounds.length - add.length };
}
