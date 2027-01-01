import { db, save, backup, restore } from './store.js';
import { BUILTIN, blankCourse, builtinGeo } from './courses.js';
import * as S from './scoring.js';
import * as T from './stats.js';
import { DRILLS, forFocus } from './drills.js';
import { legs, drop, derive, marksOn } from './shots.js';
import { Stops, addStop, atNextTee, onGreen, GLANCE_MS } from './track.js';
import { board, strokes, newPlayer } from './friends.js';
import { wind, plays } from './wind.js';
import { advice } from './advice.js';
import { dist, bearing, greenDistances, hazardsAhead, along, show, YD } from './geo.js';
import { HoleMap, savePhotos } from './map.js';
import { scene, patch, icon } from './art.js';
import { findCourses, searchPlace, loadHoles, holeWarning } from './osm.js';

const $ = s => document.querySelector(s), view = $('#view'), set = db.settings;
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const u = () => set.units === 'yd' ? 'yd' : 'm', D = m => show(m, set.units);
const over = n => n === 0 ? 'level' : n > 0 ? '+' + n : String(n);
const niceDate = d => new Date(d + 'T12:00').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });
const CLUBS = ['Driver', '3 wood', '5 wood', 'Hybrid', '3 iron', '4 iron', '5 iron', '6 iron', '7 iron', '8 iron', '9 iron', 'PW', 'AW', 'SW', 'LW', 'Putter'];
let tab = 'home', pane = 'map', hole = 0, map = null, me = null, watch = null, target = null, edit = null, editCourse = null, editTool = 'tee', statCourse = null, gpsNote = '', busy = '';

function keep() { if (!save()) toast('Your phone refused to save. Download a backup now, under Setup.', 1); }
function toast(t, bad) { const e = $('#toast'); e.textContent = t; e.className = bad ? 'on bad' : 'on'; clearTimeout(toast.t); toast.t = setTimeout(() => e.className = '', bad ? 7000 : 3200); }
function dialog(html) { const d = $('#dlg'); d.innerHTML = html; if (!d.open) d.showModal(); }
const close = () => $('#dlg').close();

// ---------- courses ----------
function courses() {
  const base = BUILTIN.map(c => { const o = db.courses[c.id] ?? {}, geo = { ...o.geo }; for (const [i, g] of Object.entries(builtinGeo(c.id))) if (geo[i]?.src !== 'hand') geo[i] = g; return { ...c, ...o, geo }; });
  return [...base, ...Object.values(db.courses).filter(c => c.custom)];
}
const course = id => courses().find(c => c.id === id);
function own(id) { const b = BUILTIN.find(c => c.id === id); return db.courses[id] ??= b ? {} : blankCourse(id, 'New course'); }
function geoOf(id, i) { return course(id)?.geo?.[i] ?? null; }
function setGeo(id, i, fn) { const o = own(id); o.geo ??= {}; const g = o.geo[i] = { ...(o.geo[i]?.src === 'hand' ? o.geo[i] : structuredClone(geoOf(id, i)) ?? {}), src: 'hand' }; fn(g); keep(); }
const mapped = c => Object.values(c.geo ?? {}).filter(g => g.tee && g.green?.c).length;
const warn = (c, i) => holeWarning(c.geo?.[i], Math.max(...c.tees.map(t => t.len[i] ?? 0)), Math.min(...c.tees.map(t => t.len[i] ?? 1e9)));

// ---------- position ----------
function gps(on) {
  if (!on) { if (watch != null) navigator.geolocation.clearWatch(watch); watch = null; me = null; return; }
  if (watch != null) return;
  if (!navigator.geolocation) { gpsNote = "This browser can't share your position."; return; }
  gpsNote = hereMe() ? '' : 'Finding you…'; gps.asked = Date.now(); watch = navigator.geolocation.watchPosition(fix, gpsError, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
}
const stops = new Stops();
let slept = false, holed = false, byHand = null, fitAt = null;
function fix(p) {
  if (watch == null) return; me = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy, t: Date.now() }; gpsNote = '';
  if (tab === 'play' && db.live) { const s = stops.add(me); walkOn(!!stops.told); if (s) stopped(s); }
  live();
}
function gpsError(e) { if (e.code === 1) { gpsNote = 'Location is off. Allow it for this app in your iPhone settings.'; gps(false); } else if (!hereMe()) gpsNote = 'No position yet. Step into the open.'; live(); }
/** Keeps a place where you stood still. Shots come from these, so nothing has to be tapped. */
function stopped(s) {
  const g = geoOf(db.live.courseId, hole), m = addStop(db.live, hole, s, g); if (m == null) return;
  keep(); refreshShots(); if (m) toast(`Shot of about ${D(m)} ${u()}. ${onGreen(s, g) ? 'On the green' : `${D(dist(s, g.green.c))} ${u()} to go`}.`);
}
/** Moves to the next hole when you reach its tee. */
function walkOn(still) {
  if ($('#dlg').open || pane !== 'map' || !me) return; const r = db.live, n = (hole + 1) % 18, g = geoOf(r.courseId, hole), next = geoOf(r.courseId, n);
  if (me.acc <= 20 && onGreen(me, g)) holed = true; if (byHand) { if (me.acc <= 20 && dist(me, byHand) > 60) byHand = null; else return; }
  if (r.holes[n].score != null || !atNextTee(me, g, next, { scored: H().score != null, holed, slept, still })) return;
  const due = H().score == null; act.hole(1, null, true); toast(due ? `Hole ${n + 1}. Hole ${(n + 17) % 18 + 1} still needs a score.` : `Hole ${n + 1}`);
}
const freshMe = () => me && Date.now() - me.t < 15000 ? me : null;
/** The last good position, kept for two minutes so a short gap in GPS does not throw you back to the tee. */
const hereMe = () => me && Date.now() - me.t < 120000 ? me : null;
setInterval(() => {
  if (watch == null || document.hidden) return; const age = Date.now() - (me?.t ?? gps.asked);
  if (age > 8000) navigator.geolocation.getCurrentPosition(fix, () => {}, { enableHighAccuracy: true, maximumAge: 0, timeout: 6000 });
  if (age > 30000 && Date.now() - gps.asked > 30000) { navigator.geolocation.clearWatch(watch); watch = null; gps(true); }
  if (me && !freshMe()) live();
}, 4000);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (watch == null) return; if (tab === 'play' && db.live && pane === 'map') { const s = Date.now() - (stops.f.at(-1)?.t ?? 0) < 4000 && stops.take(GLANCE_MS); if (s) stopped(s); } navigator.geolocation.clearWatch(watch); watch = null; me = null; gps.paused = slept = true; stops.clear(); }
  else { if (gps.paused) { gps.paused = false; gps(true); } awake(); }
});
/** Keeps the screen on during a round, because a locked phone gives the app no position. */
let lock = null;
async function awake() {
  const want = tab === 'play' && !!db.live && set.awake !== false && !document.hidden;
  if (!want) { lock?.release?.().catch(() => {}); lock = null; return; } if (awake.busy || lock && !lock.released) return;
  awake.busy = true; try { lock = await navigator.wakeLock?.request('screen') ?? null; } catch (e) { lock = null; /* low battery mode can refuse */ } awake.busy = false; if (lock && !(tab === 'play' && db.live)) awake();
}

// ---------- shared pieces ----------
const title = (t, sub = '') => `<header class="top"><h1>${esc(t)}</h1>${sub ? `<p>${sub}</p>` : ''}</header>`;
const btn = (act, label, cls = '', data = '') => `<button class="btn ${cls}" data-act="${act}" ${data}>${label}</button>`;
function tabs() {
  const live = db.live ? 'Play' : 'Start';
  const t = [['home', 'Home'], ['play', live], ['stats', 'Stats'], ['range', 'Range'], ['setup', 'Setup']];
  $('#tabs').innerHTML = t.map(([k, n]) => `<button data-act="tab" data-v="${k}" ${tab === k ? 'aria-current="page"' : ''}>${icon(k)}${n}</button>`).join('');
}
function render() {
  map?.destroy(); map = null; document.documentElement.dataset.theme = set.theme; if (tab !== 'play' && tab !== 'edit') gps(false);
  view.className = tab; view.innerHTML = ({ home, play, stats, range, setup, edit: editor, card: cardEdit, round: roundView })[tab](); tabs(); document.body.dataset.tab = tab; awake();
  const c = $('#scene'); if (c) scene(c, T.best(db.rounds, set.best), set.goal, set.theme === 'day');
  const m = $('#map'); if (m) startMap(m); else if (tab === 'play' && db.live && pane === 'map') gps(true); if (tab !== 'play' && tab !== 'edit') scrollTo(0, 0);
}

// ---------- home ----------
function home() {
  if (!set.started) return `<div id="scene" aria-hidden="true"></div>${title('Break 90')}<section class="panel"><h2>First tee</h2>
    <label>Your best 18 holes so far<input id="w-best" type="number" inputmode="numeric" min="55" max="180" placeholder="For example 92"></label>
    <label>Score you want to reach<input id="w-goal" type="number" inputmode="numeric" min="60" max="130" value="89"></label>
    <label>Distances<select id="w-units"><option value="m">Metres</option><option value="yd">Yards</option></select></label>${btn('begin', 'Start', 'go wide')}</section>
    <p class="hint">On iPhone, add this page to your Home Screen before you enter anything. Tap Share, then Add to Home Screen, and open it from there. The Home Screen app keeps its own separate rounds.</p>`;
  const b = T.best(db.rounds, set.best), ms = T.milestones(db.rounds, set.goal), f = T.focus(db.rounds, set.goal), last = [...db.rounds].sort(byDate)[0];
  const old = db.rounds.length && (!set.lastBackup || (Date.now() - set.lastBackup) > 30 * 864e5);
  return `<div id="scene" aria-hidden="true"></div>${title('Break 90')}
  <section class="score"><div><span>Best</span><b>${b ?? '–'}</b></div><div><span>Goal</span><b class="gold">${set.goal}</b></div><div><span>To go</span><b>${b == null ? '–' : Math.max(0, b - set.goal)}</b></div></section>
  ${b != null && b <= set.goal ? `<section class="panel win"><h2>Goal reached</h2><p>You shot ${b}. Ready for the next one?</p>${btn('newgoal', `Aim for ${b - 2}`, 'go')}</section>` : ''}
  ${db.live ? btn('tab', `Continue at ${esc(db.live.courseName)}`, 'go wide', 'data-v="play"') : btn('tab', 'Start a round', 'go wide', 'data-v="play"')}
  <section class="panel butter"><h2>Work on this</h2>${f.ready ? `<p class="big">${T.AREAS[f.area]}</p><p>${f.why}</p>${btn('tab', 'See the drills', '', 'data-v="range"')}` : `<p>Record ${Math.ceil((f.need - f.have) / 18)} more full round${f.need - f.have > 18 ? 's' : ''} with putts, chips and penalties, and your main weakness will show here.</p>`}</section>
  <section class="panel"><h2>Patches</h2><ul class="trophies">${ms.map(m => `<li class="${m.done ? 'won' : ''}">${patch(m.id, m.done, set.goal)}<span>${m.name}<small>${m.done ? 'Won' : 'Not yet'}</small></span></li>`).join('')}</ul></section>
  ${last ? `<section class="panel"><h2>Last round</h2>${rowRound(last)}</section>` : ''}
  ${old ? `<section class="panel"><h2>Save a backup</h2><p>Your rounds are stored only on this phone.</p>${btn('backup', 'Download backup')}</section>` : ''}`;
}
const byDate = (a, b) => a.date < b.date ? 1 : a.date > b.date ? -1 : (a.id < b.id ? 1 : -1);
function rowRound(r) { const t = S.roundTotals(r); return `<button class="row" data-act="round" data-v="${esc(r.id)}"><span>${esc(r.courseName)}<small>${niceDate(r.date)}${t.full ? '' : `, ${t.holes} holes`}</small></span><b>${t.score}<small>${over(t.over)}</small></b></button>`; }

// ---------- play ----------
function play() {
  const r = db.live; if (!r) return startForm();
  const par = r.par[hole], h = r.holes[hole], plan = S.personalPar(r.par, r.si, S.targetFor(S.sum(r.par), set.goal)), t = S.roundTotals(r), d = S.planDelta(r, plan);
  return `<header class="hole"><button data-act="hole" data-v="-1" aria-label="Previous hole">◀</button><button class="mid" data-act="card" aria-label="Show full scorecard"><b>${hole + 1}</b><span>Par ${par}<small>${r.len[hole] ? D(r.len[hole]) + ' ' + u() : ''} · SI ${r.si[hole] ?? '–'}</small></span><span class="mine">You ${plan[hole]}<small>${t.holes ? `${t.score} (${over(t.over)})` : 'No score yet'}</small></span></button><button data-act="hole" data-v="1" aria-label="Next hole">▶</button></header>
  ${t.holes && pane !== 'map' ? `<p class="plan ${d > 0 ? 'behind' : 'ahead'}">${d === 0 ? 'Right on your plan' : d < 0 ? `${-d} ahead of your plan` : `${d} behind your plan`} for ${S.targetFor(S.sum(r.par), set.goal)}</p>` : ''}
  ${pane === 'map' && geoOf(r.courseId, hole)?.green?.c ? '' : `<div class="seg" role="group" aria-label="View"><button data-act="pane" data-v="map" aria-pressed="${pane === 'map'}">Map</button><button data-act="pane" data-v="score" aria-pressed="${pane === 'score'}">Score</button></div>`}
  ${pane === 'map' ? mapPane(r) : scorePane(h, par)}`;
}
function startForm() {
  startForm.f ??= new Set(); const cs = courses(), sel = startForm.c ??= cs[0].id, c = course(sel) ?? cs[0];
  return `${title('Tee off')}<section class="panel"><label>Course<select data-ch="startcourse">${cs.map(x => `<option value="${esc(x.id)}" ${x.id === c.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
  <label>Tees<select id="st-tee">${c.tees.map((t, i) => `<option value="${i}" ${/white/i.test(t.name) ? 'selected' : ''}>${esc(t.name)}${t.len.every(x => x) ? `, ${D(S.sum(t.len))} ${u()}` : ''}</option>`).join('')}</select></label>
  <label>First hole<select id="st-hole"><option value="0">1</option><option value="9">10</option></select></label><label>Date<input type="date" id="st-date" value="${today()}" max="${today()}"></label><h3>Playing with</h3><p class="hint">Friends' scores stay on this round. Your stats only ever use your own.</p>${db.friends.length ? `<div class="chips">${db.friends.map((f, i) => `<button data-act="pickfriend" data-v="${i}" aria-pressed="${startForm.f.has(f.name)}">${esc(f.name)}</button>`).join('')}</div>` : ''}${btn('newfriend', 'Add a friend')}
  ${startForm.f.size ? `<label>Your course handicap, for net scores<input id="st-hcp" type="number" inputmode="numeric" min="-10" max="54" value="${set.hcp ?? ''}"></label>` : ''}${btn('start', 'Play', 'go wide')}
  <p class="hint">${mapped(c)} of 18 holes are on the map.${mapped(c) < 18 ? ' Scoring works without them.' : ''}${c.newer && !set.key ? ' The free aerial photos were taken before this course was built, so its pictures need the newer photos under Setup.' : ''} ${c.note ? esc(c.note) : ''}</p>${mapped(c) < 18 ? btn('edit', 'Set up the map', '', `data-v="${esc(c.id)}"`) : ''}</section>
  <section class="panel"><h2>Add an old round</h2><p>Only know the totals? Enter those and leave the rest blank.</p>${btn('totals', 'Enter totals')}</section>`;
}
const pick = (k, vals, cur, lab = x => x) => `<div class="picks">${vals.map(v => `<button data-act="put" data-k="${k}" data-v="${v}" aria-pressed="${cur === v}">${lab(v)}</button>`).join('')}</div>`;
function pad(k, cur, name) {
  const b = (v, l, s) => `<button class="p${v}" data-act="put" data-k="${k}" data-v="${v}" aria-pressed="${cur === v}" aria-label="${name}: ${l}">${s}</button>`;
  return `<div class="dpad" role="group" aria-label="${name}">${b('X', 'long', 'Long')}${b('L', 'missed left', 'Left')}${b('hit', 'hit', 'Hit')}${b('R', 'missed right', 'Right')}${b('S', 'short', 'Short')}</div>`;
}
function scorePane(h, par) {
  const g = S.gir(h, par), bad = S.check(h), pn = h.pen, lab = v => { const d = v - par; return `${v}<small>${v === 1 ? 'ace' : d === -3 ? 'albatross' : d === -2 ? 'eagle' : d === -1 ? 'birdie' : d === 0 ? 'par' : d === 1 ? 'bogey' : d === 2 ? 'double' : '+' + d}</small>`; };
  const sc = [par - 1, par, par + 1, par + 2, par + 3]; if (h.score != null && !sc.includes(h.score)) h.score < par ? sc.unshift(h.score) : sc.push(h.score);
  return `<section class="panel entry"><h2>Score</h2>${pick('score', sc, h.score, lab)}<div class="pair">${btn('bump', '− 1', 'sm', 'data-v="-1"')}${btn('bump', '+ 1', 'sm', 'data-v="1"')}</div>
  <h2>Putts</h2>${pick('putts', [0, 1, 2, 3, 4], h.putts, v => v === 4 ? '4+' : v)}${h.putts >= 4 ? `<div class="pair">${btn('putt', '− 1 putt', 'sm', 'data-v="-1"')}<b>${h.putts}</b>${btn('putt', '+ 1 putt', 'sm', 'data-v="1"')}</div>` : ''}
  <div class="pads">${par > 3 ? `<div><h2>Tee shot</h2>${pad('tee', h.tee, 'Tee shot')}</div>` : ''}<div><h2>${par > 3 ? 'Approach' : 'Tee shot'}</h2>${pad('app', h.app, 'Approach')}</div></div>
  <p class="hint">${g == null ? 'Green in regulation is worked out from score and putts.' : `Green in regulation: <b>${g ? 'yes' : 'no'}</b>. <button class="link" data-act="gir">Change</button>`}</p>
  <h2>Chips and bunker shots</h2>${pick('around', [0, 1, 2, 3, 4], h.around)}${h.around ? `<h3>How many from sand?</h3>${pick('sand', Array.from({ length: h.around + 1 }, (_, i) => i), h.sand)}` : ''}
  <h2>Penalties</h2><div class="picks pen"><button data-act="pen" data-v="none" aria-pressed="${!!pn && !S.penStrokes(pn)}">None</button><button data-act="pen" data-v="drop" aria-pressed="${!!pn?.drop}">Tee drop${pn?.drop ? ' ×' + pn.drop : ''}</button><button data-act="pen" data-v="ob" aria-pressed="${!!pn?.ob}">Tee OB or lost${pn?.ob ? ' ×' + pn.ob : ''}</button><button data-act="pen" data-v="other" aria-pressed="${!!pn?.other}">Other${pn?.other ? ' ×' + pn.other : ''}</button></div>
  ${bad ? `<p class="alert">${bad}</p>` : ''}
  <details ${h.club || h.putt1 != null || h.note ? 'open' : ''}><summary>More detail</summary>${par > 3 ? `<label>Club off the tee<select data-ch="club"><option value="">Not recorded</option>${CLUBS.slice(0, -1).map(c => `<option ${h.club === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>` : ''}<label>First putt, metres<input data-ch="putt1" type="number" inputmode="decimal" min="0" max="60" step="0.5" value="${h.putt1 ?? ''}"></label><label>Note<input data-ch="note" maxlength="140" value="${esc(h.note)}"></label></details>
  ${friendRows(par)}<div class="pair">${btn('clear', 'Clear hole', 'sm')}${btn('next', 'Next hole', 'go')}</div>${btn('finish', 'Finish round', 'wide')}</section>`;
}
function friendRows(par) {
  const ps = db.live.players ?? []; if (!ps.length) return '';
  return `<h2>Friends</h2><div class="friends">${ps.map((p, i) => { const s = p.scores[hole], k = strokes(p.hcp, db.live.si[hole]); return `<div><span>${esc(p.name)}${k > 0 ? `<small>Gets ${k}</small>` : ''}</span><button data-act="fs" data-v="-1" data-k="${i}" aria-label="One less for ${esc(p.name)}">−</button><b>${s ?? '–'}</b><button data-act="fs" data-v="1" data-k="${i}" aria-label="One more for ${esc(p.name)}">+</button></div>`; }).join('')}</div>`;
}
function boardTable(r) {
  if (!r.players?.length) return ''; const b = board(r), net = b.some(x => x.points != null);
  return `<h3>Group</h3><table class="nums"><tr><th>Player</th><th>Score</th>${net ? '<th>Net</th><th>Points</th>' : ''}<th>Holes</th></tr>${b.sort((x, y) => net ? (y.points ?? -1) - (x.points ?? -1) : x.over - y.over).map(x => `<tr><td>${esc(x.name)}</td><td><b>${x.holes ? x.gross : '–'}</b>${x.holes ? ` (${over(x.over)})` : ''}</td>${net ? `<td>${x.net ?? '–'}</td><td>${x.points ?? '–'}</td>` : ''}<td>${x.holes}</td></tr>`).join('')}</table>${net ? '<p class="hint">Points are Stableford, using each course handicap.</p>' : ''}`;
}
function shotList() {
  const r = db.live, g = geoOf(r.courseId, hole), ls = legs(r, hole, g?.green?.c); if (!ls.length) return '';
  return `<section class="panel"><h2>Your shots</h2><ol class="shots">${ls.map((l, i) => `<li><button data-act="shotedit" data-v="${i}"><span>${i + 1}. ${esc(l.club ?? 'No club')}<small>${l.left < 12 ? 'On or near the green' : `${D(l.left)} ${u()} left to the hole`}</small></span><b>${D(l.m)}<small>${u()}</small></b></button></li>`).join('')}</ol><p class="hint">Worked out from where you stopped. Tap a shot to add a club, move it or delete it.</p></section>`;
}
function mapPane(r) {
  const g = geoOf(r.courseId, hole), prev = (hole + 17) % 18, due = r.holes[prev].score == null && marksOn(r, prev).length ? prev : -1;
  if (!g?.green?.c) return `<section class="panel"><h2>No map for this hole yet</h2><p>Stand on the green and mark it, or place it on the satellite image.</p><p id="gpsline" class="hint">${esc(gpsNote)}</p>${btn('markgreen', 'I am on the green', 'go wide')}${btn('edit', 'Set up the map', 'wide', `data-v="${esc(r.courseId)}"`)}</section>`;
  return `<div class="stage"><canvas id="map" role="img" aria-label="Map of hole ${hole + 1}"></canvas><div id="dist" class="dist" aria-live="off"></div><div class="tools"><button data-act="mode">${set.map === 'sat' ? 'Drawn' : 'Photo'}</button><button data-act="refit">Fit</button><button data-act="layups">Lay up</button></div><p class="credit">${credit(g)}</p></div>
  <div class="info"><div id="wind" class="wind"></div><div id="haz" class="haz"></div></div><p id="gpsline" class="hint"></p>${warn(course(r.courseId), hole) ? `<p class="alert">${warn(course(r.courseId), hole)} ${`<button class="link" data-act="edit" data-v="${esc(r.courseId)}">Fix it</button>`}</p>` : ''}${due >= 0 ? `<div class="pair">${btn('scoredue', `Score hole ${due + 1}`, '', `data-v="${due}"`)}${btn('pane', `Score hole ${hole + 1}`, 'go', 'data-v="score"')}</div>` : btn('pane', 'Enter score', 'go wide', 'data-v="score"')}<div id="shots">${shotList()}</div>`;
}
const credit = g => `${set.map === 'sat' ? set.key ? 'Photo: Esri, Maxar, Earthstar Geographics. ' : 'Photo: State Copyright © CD:NGI. ' : ''}${/osm/.test(g?.src ?? '') ? '© OpenStreetMap contributors' : ''}`;
function from(g) { const ball = db.live && marksOn(db.live, hole).at(-1); const p = hereMe(); return p && p.acc <= 60 && g?.green?.c && dist(p, g.green.c) < 1000 ? { p, real: true } : ball ? { p: ball.p, real: false, ball: true } : g?.tee ? { p: g.tee, real: false } : null; }
/** The line of play from a spot to the green, following the bends that are still ahead. */
function path(g, s) { const c = g.green.c, d = dist(s.p, c); return [s.p, ...(g.line ?? []).slice(1, -1).filter(q => dist(q, c) < d - 20 && dist(q, s.p) > 20), c]; }
function defaultTarget(g, s) {
  const c = g.green.c, d = dist(s.p, c), drive = T.clubDistances([...db.rounds, db.live], set.clubs).Driver?.m ?? 200; if (d < Math.max(190, drive * .95)) return { ...c };
  const l = path(g, s); let left = Math.min(drive, d - 60); for (let i = 1; i < l.length; i++) { const k = dist(l[i - 1], l[i]); if (k >= left) return along(l[i - 1], l[i], left / k); left -= k; } return { ...c };
}
/** The spot on the line of play that leaves m metres to the middle of the green. */
function layup(g, s, m) { const l = path(g, s), c = g.green.c; for (let i = l.length - 2; i >= 0; i--) if (dist(l[i], c) >= m) { let a = 0, b = 1; for (let k = 0; k < 30; k++) { const t = (a + b) / 2; dist(along(l[i], l[i + 1], t), c) > m ? a = t : b = t; } return along(l[i], l[i + 1], a); } return null; }
const LAY = [150, 100, 75, 50];
function startMap(cv) {
  if (tab === 'edit') { startEditMap(cv); return; }
  const g = geoOf(db.live.courseId, hole), a = from(g);
  target = a ? defaultTarget(g, a) : null; live.mine = false; fitAt = a?.real ? { ...a.p } : null; map = new HoleMap(cv, { target: p => { target = p; live.mine = true; live(); }, tap: p => { if (moving != null) { const m = marksOn(db.live, hole)[moving]; moving = null; m.p = p; db.live.shots = derive(db.live); keep(); target = null; live.mine = false; refreshShots(); live(); toast('Moved.'); return; } target = p; live.mine = true; live(); }, tileError: () => tileFail() });
  live(); map.fit(a && dist(a.p, g.green.c) > 40 ? a.p : g.tee ?? g.green.c, g.green.c, 74); gps(true); live(); const id = db.live.courseId; wind(id, g.green.c).then(w => { live.wind = w; live(); }).catch(() => {});
}
function tileFail() { if (tileFail.done) return; tileFail.done = true; toast("Some photos didn't load. Check your signal. Distances still work.", 1); }
let moving = null;
function refreshShots() { const e = $('#shots'); if (e) e.innerHTML = shotList(); }
/** Updates numbers on the map without redrawing the whole page. */
function live() {
  const line = $('#gpsline'), p = hereMe(), old = p && !freshMe();
  if (line) line.textContent = gpsNote || (old && tab !== 'edit' ? 'No new GPS position for a moment. Showing your last one.' : p && (p.acc > 15 || tab === 'edit') ? `GPS accurate to about ${Math.round(p.acc)} m${p.acc > 15 ? '. Treat distances as rough.' : ''}` : '');
  if (tab === 'edit') { if (map) map.set(editHole()); return; }
  if (!map || !db.live) return; const g = geoOf(db.live.courseId, hole), a = from(g), box = $('#dist'); if (!g) return;
  if (!a) { box.innerHTML = '<span>Waiting for your position</span>'; map.set({ geo: g, mode: set.map, key: set.key, me: p, acc: p?.acc }); return; }
  // Move on to the next target once you have walked up to, or past, the old one.
  if (a.real && (!live.mine || (target && (dist(a.p, target) < 25 || dist(target, g.green.c) > dist(a.p, g.green.c))))) { target = defaultTarget(g, a); live.mine = false; }
  if (a.real && !live.mine && map.ptr.size === 0 && Date.now() - (map.touched ?? 0) > 20000 && dist(a.p, g.green.c) > 15 && (!fitAt || dist(a.p, fitAt) > 25)) { fitAt = { ...a.p }; map.fit(a.p, g.green.c, 74); }
  target ??= defaultTarget(g, a); const at = dist(target, g.green.c) < 8;
  const d = greenDistances(a.p, g.green), cd = T.clubDistances([...db.rounds, db.live], set.clubs), td = target && dist(a.p, target), w = live.wind && plays(td, bearing(a.p, target), live.wind), club = T.suggestClub(w ? w.m : td, cd);
  box.innerHTML = `<small>Back ${D(d.b)}</small><b>${D(d.c)}<i>${u()}</i></b><small>Front ${D(d.f)}</small><span>${a.real ? `from you ±${D(a.p.acc)}` : a.ball ? 'from your last stop' : 'from the tee'}</span>${club ? `<span class="club">${esc(club)}</span>` : ''}`;
  const hz = hazardsAhead(a.p, g.green.c, g.haz).slice(0, 4);
  $('#haz').innerHTML = hz.map(h => `<span class="${h.kind}">${h.kind === 'water' ? 'Water' : 'Bunker'} ${h.side}<b>${D(h.near)}${h.far - h.near > 2 ? `–${D(h.far)}` : ''}</b></span>`).join('');
  const far = dist(a.p, g.green.c), arcs = Object.entries(cd).filter(([c, v]) => c !== 'Putter' && v.m < far + 10).sort((x, y) => y[1].m - x[1].m).slice(0, 3).map(([name, v]) => ({ name, m: v.m }));
  map.set({ geo: g, mode: set.map, key: set.key, me: p, acc: p?.acc, start: a.p, target, arcs, labels: [D(td), at ? null : D(dist(target, g.green.c))], shots: marksOn(db.live, hole), legs: legs(db.live, hole).map(l => ({ ...l, label: D(l.m) })) });
  $('#wind').innerHTML = w ? `<svg viewBox="0 0 24 24" style="transform:rotate(${Math.round(live.wind.from + 180 + map.rot * 180 / Math.PI)}deg)" aria-hidden="true"><path d="M12 21V4M5 11l7-7 7 7"/></svg><span>${Math.round(live.wind.kmh)} km/h ${w.word}<small>${live.wind.kmh < 5 ? 'Little effect' : `Plays about ${D(w.m)}`}</small></span>` : '';
}
function cardTable(r, plan) {
  const row = (a, b) => `<table class="card"><tr><th>Hole</th>${r.par.slice(a, b).map((_, i) => `<th>${a + i + 1}</th>`).join('')}<th>${a ? 'In' : 'Out'}</th></tr><tr><td>Par</td>${r.par.slice(a, b).map(p => `<td>${p}</td>`).join('')}<td>${S.sum(r.par.slice(a, b))}</td></tr>${plan ? `<tr class="me"><td>Plan</td>${plan.slice(a, b).map(p => `<td>${p}</td>`).join('')}<td>${S.sum(plan.slice(a, b))}</td></tr>` : ''}<tr class="sc"><td>Score</td>${r.holes.slice(a, b).map((h, i) => `<td class="${h.score == null ? '' : h.score < r.par[a + i] ? 'under' : h.score === r.par[a + i] ? 'even' : h.score > r.par[a + i] + 1 ? 'dbl' : ''}">${h.score ?? ''}</td>`).join('')}<td>${S.sum(r.holes.slice(a, b).map(h => h.score ?? 0)) || ''}</td></tr><tr><td>Putts</td>${r.holes.slice(a, b).map(h => `<td>${h.putts ?? ''}</td>`).join('')}<td>${S.sum(r.holes.slice(a, b).map(h => h.putts ?? 0)) || ''}</td></tr></table>`;
  return `<div class="scroll">${row(0, 9)}</div><div class="scroll">${row(9, 18)}</div>`;
}

// ---------- rounds ----------
let openRound = null;
function roundView() {
  const r = db.rounds.find(x => x.id === openRound); if (!r) { tab = 'stats'; return stats(); } const t = S.roundTotals(r), s = T.summary([r], set.goal);
  const facts = r.kind === 'totals' ? [['Putts', r.totals.putts], ['Greens hit', r.totals.gir], ['Fairways hit', r.totals.fir], ['Penalties', r.totals.pens]] : [['Putts', s.puttN === t.holes ? S.sum(s.H.map(x => x.h.putts)) : null], ['Greens hit', s.girN === t.holes ? s.H.filter(x => S.gir(x.h, x.par)).length : null], ['Fairways hit', s.firN ? `${s.teeDirs.hit} of ${s.firN}` : null], ['Penalties', s.penN === t.holes ? s.penAll : null]];
  return `${title(r.courseName, niceDate(r.date))}<section class="score"><div><span>Score</span><b>${t.score}</b></div><div><span>To par</span><b>${over(t.over)}</b></div><div><span>Holes</span><b>${t.holes}</b></div></section>
  ${r.kind === 'totals' ? '' : cardTable(r)}${r.players?.length ? `<section class="panel">${boardTable(r)}</section>` : ''}${tips(advice([r], set.goal), 'From this round')}<section class="panel"><dl class="facts">${facts.map(([a, b]) => `<div><dt>${a}</dt><dd>${b ?? '–'}</dd></div>`).join('')}</dl></section>
  ${r.marks?.length ? `<section class="panel"><h2>Shots</h2><dl class="facts one">${r.par.map((_, i) => [i, legs(r, i)]).filter(x => x[1].length).map(([i, l]) => `<div><dt>Hole ${i + 1}</dt><dd>${l.map(x => `${esc(x.club ?? 'Shot')} ${D(x.m)}`).join(', ')}</dd></div>`).join('')}</dl></section>` : ''}
  <div class="pair">${btn('tab', 'Back', '', 'data-v="stats"')}${r.kind === 'totals' || db.live ? '' : btn('reopen', 'Edit round', '')}${btn('delround', 'Delete', 'danger')}</div>`;
}

const tips = (a, t) => a.length ? `<section class="panel"><h2>${t}</h2><ol class="tips">${a.map(x => `<li><b>${x.title}</b><p>${esc(x.why)}</p><p>${x.todo}</p><small>Drill: ${DRILLS[x.drill].name}</small></li>`).join('')}</ol></section>` : '';

// ---------- stats ----------
function trend(rs) {
  const v = rs.filter(r => S.roundTotals(r).full && (r.kind === 'totals' ? r.parTotal : S.sum(r.par)) >= 68).sort((a, b) => -byDate(a, b)).slice(-20).map(r => ({ s: S.roundTotals(r).score, d: r.date }));
  if (v.length < 2) return '<p>Your score chart starts after two full rounds.</p>';
  const lo = Math.min(set.goal, ...v.map(x => x.s)) - 3, hi = Math.max(set.goal, ...v.map(x => x.s)) + 3, X = i => 36 + i * 290 / (v.length - 1);
  const y = s => 158 - (s - lo) / (hi - lo) * 136, lastI = v.length - 1, bi = v.reduce((b, x, i) => x.s < v[b].s ? i : b, 0);
  return `<svg class="trend" viewBox="0 0 340 176" role="img" aria-label="Scores over your last ${v.length} full rounds. Best ${v[bi].s}, latest ${v[lastI].s}, goal ${set.goal}."><line x1="30" x2="330" y1="${y(set.goal)}" y2="${y(set.goal)}" class="goal"/><text x="2" y="${y(set.goal) + 4}" class="gt">${set.goal}</text><polyline points="${v.map((x, i) => `${X(i)},${y(x.s)}`).join(' ')}"/>${v.map((x, i) => `<rect x="${X(i) - 4}" y="${y(x.s) - 4}" width="8" height="8" class="${x.s <= set.goal ? 'ok' : ''}"><title>${niceDate(x.d)}: ${x.s}</title></rect>`).join('')}${[...new Set([bi, lastI])].map(i => `<text x="${X(i)}" y="${y(v[i].s) - 10}" text-anchor="${i === lastI ? 'end' : i ? 'middle' : 'start'}">${v[i].s}</text>`).join('')}</svg>`;
}
function stats() {
  const rs = db.rounds, s = T.summary(rs, set.goal), hc = S.handicap(rs), p = (v, d = 0) => v == null ? '–' : v.toFixed(d), pc = v => v == null ? '–' : Math.round(v) + '%';
  if (!rs.length) return `${title('Stats')}<section class="panel"><p>No rounds yet. Play one, add an old one, or load the file made from your 18Birdies screenshots.</p>${btn('tab', 'Start a round', 'go', 'data-v="play"')}${btn('load', 'Load a file')}</section>`;
  const list = [['Fairways hit', pc(s.fir), '45%', '48%'], ['Greens in regulation', pc(s.gir), '14%', '32%'], ['Up and down', pc(s.upDown), '31%', '39%'], ['Sand saves', pc(s.sand), '15%', '20%'], ['Putts per 18', p(s.putts, 1), '33.4', '31.2'], ['Three putts', pc(s.three), '13%', '7%'], ['Doubles or worse per 18', p(s.doubles, 1), '6.7', '2.9'], ['Penalties per 18', p(s.pens, 1), '', '']];
  const mx = s.loss && Math.max(1, ...Object.values(s.loss).map(Math.abs)), miss = (d, n, t) => n ? `<div><h3>${t}</h3><div class="dpad read">${[['X', 'Long'], ['L', 'Left'], ['hit', 'Hit'], ['R', 'Right'], ['S', 'Short']].map(([k, l]) => `<span class="p${k}" style="--a:${Math.round(d[k] / n * 100)}%">${l}<b>${Math.round(d[k] / n * 100)}%</b></span>`).join('')}</div><small>${n} shots</small></div>` : '';
  const played = courses().filter(c => rs.some(r => r.courseId === c.id && r.kind !== 'totals')), sc = played.find(c => c.id === statCourse) ?? played[0], ht = sc ? T.holeTable(rs, sc.id) : [], cd = T.clubDistances(rs, set.clubs);
  return `${title('Stats', `${rs.length} round${rs.length > 1 ? 's' : ''}`)}<section class="panel"><h2>Score</h2>${trend(rs)}</section>
  <section class="panel"><h2>Where shots go</h2>${s.loss ? `<p>Shots per 18 holes compared with a round of ${set.goal} on a par 72. Estimated from ${s.detailed} fully recorded holes.</p><ul class="bars">${Object.entries(s.loss).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<li><span>${T.AREAS[k]}</span><i><em class="${v > 0 ? 'lost' : 'won'}" style="width:${Math.abs(v) / mx * 50}%;${v > 0 ? 'left:50%' : 'right:50%'}"></em></i><b>${Math.abs(v) < .05 ? '0' : (v > 0 ? '+' : '−') + Math.abs(v).toFixed(1)}</b></li>`).join('')}</ul><p class="hint">Right of the line means extra shots. Left means shots saved.</p>` : '<p>Fill in putts, chips and penalties on each hole to see this.</p>'}</section>
  <section class="panel"><h2>Your numbers</h2><table class="nums"><tr><th></th><th>You</th><th>20 hcp</th><th>10 hcp</th></tr>${list.map(r => `<tr><td>${r[0]}</td><td><b>${r[1]}</b></td><td>${r[2]}</td><td>${r[3]}</td></tr>`).join('')}</table><p class="hint">Handicap averages: Arccos, published by Golf Monthly. Blank fields are left out.</p></section>
  ${s.teeN + s.appN ? `<section class="panel"><h2>Misses</h2><div class="pads">${miss(s.teeDirs, s.teeN, 'Tee shots')}${miss(s.appDirs, s.appN, 'Approach shots')}</div></section>` : ''}
  ${ht.length ? `<section class="panel"><h2>Toughest holes</h2>${played.length > 1 ? `<label>Course<select data-ch="statcourse">${played.map(c => `<option value="${esc(c.id)}" ${c.id === sc.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : `<p>${esc(sc.name)}</p>`}<table class="nums"><tr><th>Hole</th><th>Par</th><th>Average</th><th>Best</th></tr>${ht.slice(0, 6).map(h => `<tr><td>${h.i + 1}</td><td>${h.par}</td><td><b>${(h.par + h.avg).toFixed(1)}</b></td><td>${h.par + h.best}</td></tr>`).join('')}</table></section>` : ''}
  ${Object.keys(cd).length ? `<section class="panel"><h2>Club distances</h2><table class="nums"><tr><th>Club</th><th>${u() === 'm' ? 'Metres' : 'Yards'}</th><th>Shots</th></tr>${Object.entries(cd).sort((a, b) => b[1].m - a[1].m).map(([c, v]) => `<tr><td>${esc(c)}</td><td><b>${D(v.m)}</b></td><td>${v.typed ? 'Typed in' : v.n}</td></tr>`).join('')}</table></section>` : ''}
  <section class="panel"><h2>Handicap estimate</h2>${hc.index == null ? `<p>Needs three full rounds on a course with a rating and slope. You have ${hc.count}.</p>` : `<p class="big">${hc.index.toFixed(1)}</p><p>From ${hc.count} rounds. This isn't an official handicap. Check the course rating and slope under Setup.</p>`}</section>
  <section class="panel"><h2>All rounds</h2>${[...rs].sort(byDate).map(rowRound).join('')}</section>`;
}

// ---------- range ----------
function range() {
  const f = T.focus(db.rounds, set.goal), ids = f.ready ? forFocus(f) : [], rest = Object.keys(DRILLS).filter(k => !ids.includes(k));
  const one = k => { const d = DRILLS[k], log = db.drills.filter(x => x.drill === k).slice(-5), b = Math.max(...db.drills.filter(x => x.drill === k).map(x => x.score), -1); return `<article class="drill"><h3>${d.name}</h3><small>${T.AREAS[d.area]}</small><ol>${d.how.map(x => `<li>${x}</li>`).join('')}</ol><p>Aim for <b>${d.target}</b> ${d.unit}.${b >= 0 ? ` Your best is <b>${b}</b>.` : ''}</p>${log.length ? `<p class="log">${log.map(x => `<span class="${x.score >= d.target ? 'ok' : ''}">${x.score}</span>`).join('')}</p>` : ''}${btn('drill', 'Record a result', '', `data-v="${k}"`)}</article>`; };
  const recent = [...db.rounds].sort(byDate).slice(0, 10);
  return `${title('Practice range')}${tips(advice(recent, set.goal, 18), 'Your next three fixes').replace('next three', advice(recent, set.goal, 18).length === 3 ? 'next three' : 'next')}${f.ready ? `<section class="panel focus"><h2>${f.early ? 'Early sign' : 'Main focus'}</h2><p class="big">${T.AREAS[f.area]}</p><p>${f.why}</p><p>${f.lost > 0 ? `That area costs you about ${f.lost.toFixed(1)} shots per round more than a round of ${set.goal} allows.` : `You are already inside a round of ${set.goal} in every area. This one has the least to spare.`}${f.early ? ' Two more rounds will make this firmer.' : ''}</p></section><section class="panel">${ids.map(one).join('')}</section>` : `<section class="panel"><p>Your focus shows after three fully recorded rounds. You have ${f.have} of ${f.need} holes. Every drill is open until then.</p></section>`}
  <section class="panel"><details ${f.ready ? '' : 'open'}><summary>${f.ready ? 'All other drills' : 'All drills'}</summary>${rest.map(one).join('')}</details><p class="hint">These are general coaching drills. For a fault that keeps coming back, book a lesson with a professional.</p></section>`;
}

// ---------- setup ----------
function setup() {
  return `${title('Setup')}<section class="panel"><h2>Goal</h2><label>Target score, par 72<input type="number" inputmode="numeric" min="60" max="130" data-ch="goal" value="${set.goal}"></label><label>Best score before this app<input type="number" inputmode="numeric" min="55" max="180" data-ch="best" value="${set.best ?? ''}"></label>
  <label>Distances<select data-ch="units"><option value="m" ${set.units === 'm' ? 'selected' : ''}>Metres</option><option value="yd" ${set.units === 'yd' ? 'selected' : ''}>Yards</option></select></label><label>Look<select data-ch="theme"><option value="day" ${set.theme === 'day' ? 'selected' : ''}>Clubhouse cream</option><option value="night" ${set.theme === 'night' ? 'selected' : ''}>Evening green</option></select></label><label>Screen during a round<select data-ch="awake"><option value="on" ${set.awake !== false ? 'selected' : ''}>Stays on</option><option value="off" ${set.awake === false ? 'selected' : ''}>Locks as usual</option></select></label><p class="hint">Staying on lets GPS keep following you, but uses more battery. GPS stops while the phone is locked or another app is open. It finds you again when you come back.</p></section>
  <section class="panel"><h2>Courses</h2>${courses().map(c => `<div class="row static"><span>${esc(c.name)}<small>${mapped(c)} of 18 holes mapped</small></span><span class="two">${btn('edit', 'Map', 'sm', `data-v="${esc(c.id)}"`)}${btn('cardedit', 'Card', 'sm', `data-v="${esc(c.id)}"`)}</span></div>`).join('')}${btn('newcourse', 'Add another course')}</section>
  <section class="panel"><h2>Newer photos</h2><p>The app already shows real aerial photos from South Africa's national mapping office. Add a key from a free Esri account for newer pictures. Zimbali Lakes needs this. Esri gives two million free map tiles a month. The key stays on this phone.</p><label>Esri API key<input data-ch="key" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(set.key)}"></label><a class="link" href="https://location.arcgis.com/sign-up/" target="_blank" rel="noopener">Create a free account</a></section>
  <section class="panel"><h2>Club distances</h2><p>Type how far each club usually goes. Three marked shots with a club replace your number.</p><div class="clubs">${CLUBS.slice(0, -1).map(c => `<label>${c}<input type="number" inputmode="numeric" min="5" max="350" data-ch="clubm" data-k="${c}" value="${set.clubs[c] ? D(set.clubs[c]) : ''}"></label>`).join('')}</div></section>
  <section class="panel"><h2>Your data</h2><p>Rounds are stored only on this phone.${set.lastBackup ? ` Last backup: ${niceDate(new Date(set.lastBackup).toISOString().slice(0, 10))}.` : ''}</p><div class="pair">${btn('backup', 'Download backup')}${btn('load', 'Load a file')}</div></section>
  <p class="hint">Map shapes © OpenStreetMap contributors, used under the ODbL. Course cards come from public websites, so check them against the card at the club.</p>`;
}
function cardEdit() {
  const c = course(editCourse);
  return `${title('Course card')}<section class="panel">${c.custom ? `<label>Name<input data-ch="cname" value="${esc(c.name)}" maxlength="60"></label>` : `<p class="big">${esc(c.name)}</p>`}<label>Tees<select data-ch="ctee">${c.tees.map((t, i) => `<option value="${i}" ${i === (cardEdit.t ?? 0) ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
  ${(t => `<div class="pair"><label>Course rating<input type="number" step="0.1" inputmode="decimal" data-ch="cr" value="${t.cr ?? ''}"></label><label>Slope<input type="number" inputmode="numeric" data-ch="slope" value="${t.slope ?? ''}"></label></div><table class="nums edit"><tr><th>Hole</th><th>Par</th><th>Index</th><th>${u() === 'm' ? 'Metres' : 'Yards'}</th></tr>${c.par.map((p, i) => `<tr><td>${i + 1}</td><td><input aria-label="Par, hole ${i + 1}" type="number" inputmode="numeric" data-ch="cpar" data-k="${i}" value="${p}"></td><td><input aria-label="Stroke index, hole ${i + 1}" type="number" inputmode="numeric" data-ch="csi" data-k="${i}" value="${c.si[i]}"></td><td><input aria-label="Length, hole ${i + 1}" type="number" inputmode="numeric" data-ch="clen" data-k="${i}" value="${t.len[i] ? D(t.len[i]) : ''}"></td></tr>`).join('')}</table>`)(c.tees[cardEdit.t ?? 0])}
  ${c.note ? `<p class="hint">${esc(c.note)}</p>` : ''}<p class="hint">Changes apply to new rounds. Saved rounds keep the card they were played on.</p>${btn('tab', 'Done', 'go wide', 'data-v="setup"')}${c.custom ? btn('delcourse', 'Delete course', 'danger wide') : btn('resetcard', 'Use the built in card again', 'wide')}</section>`;
}

// ---------- map editor ----------
const TOOLS = [['tee', 'Tee'], ['f', 'Front'], ['c', 'Middle'], ['b', 'Back'], ['bunker', 'Bunker'], ['water', 'Water']];
const editHole = () => ({ geo: geoOf(editCourse, edit) ?? {}, mode: 'sat', key: set.key, edit: true, me: freshMe(), acc: freshMe()?.acc });
function editor() {
  const c = course(editCourse), g = c.geo?.[edit], w = warn(c, edit);
  return `<header class="hole"><button data-act="ehole" data-v="-1" aria-label="Previous hole">◀</button><div class="mid"><b>${edit + 1}</b><span>${esc(c.name)}<small>Par ${c.par[edit]} · ${mapped(c)} of 18 mapped</small></span></div><button data-act="ehole" data-v="1" aria-label="Next hole">▶</button></header>
  <div class="tray">${TOOLS.map(([k, n]) => `<button data-act="tool" data-v="${k}" aria-pressed="${editTool === k}">${n}</button>`).join('')}</div>
  <div class="stage"><canvas id="map" role="img" aria-label="Map editor"></canvas><div class="tools"><button data-act="zin" aria-label="Zoom in">+</button><button data-act="zout" aria-label="Zoom out">−</button><button data-act="locate">Me</button></div><p class="credit">${credit(g)}</p></div>
  <div class="pair">${btn('osm', 'Find map shapes', 'go')}${btn('here', 'Mark where I stand')}</div><div class="pair">${btn('cleargeo', 'Clear hole', 'sm')}${btn('doneedit', 'Done', 'sm')}</div>
  <p class="hint" id="gpsline">${esc(gpsNote)}</p><p class="hint">${busy ? esc(busy) : `Tap the map to place the ${({ tee: 'tee', f: 'front of the green', c: 'middle of the green', b: 'back of the green' })[editTool] ?? editTool}.`}</p>${w ? `<p class="alert">${w}</p>` : ''}${g?.dup ? '<p class="alert">Two mapped holes share this number. The one closest to the card was used, so check it.</p>' : ''}`;
}
function startEditMap(cv) {
  const c = course(editCourse), g = c.geo?.[edit]; map = new HoleMap(cv, { tap: p => place(p), tileError: tileFail }); map.set(editHole());
  if (g?.tee && g.green?.c) map.fit(g.tee, g.green.c); else {
    const near = g?.green?.c ?? g?.tee ?? c.geo?.[edit - 1]?.green?.c ?? editor.last ?? c.center; if (near) map.look(near, 450); else { const r = c.region ?? BUILTIN[0].region; map.look({ lat: (r.s + r.n) / 2, lon: (r.w + r.e) / 2 }, 9000); }
  } gps(true);
}
function place(p) {
  editor.last = p; setGeo(editCourse, edit, g => {
    if (editTool === 'tee') { g.tee = p; g.line = null; } else if (editTool === 'bunker' || editTool === 'water') (g.haz ??= []).push({ kind: editTool, p });
    else { g.green ??= {}; g.green[editTool] = p; if (editTool !== 'c' && g.green.f && g.green.b && !g.green.c) g.green.c = along(g.green.f, g.green.b, .5); g.green.poly = null; g.line = null; }
  }); if (editTool === 'tee') editTool = 'f'; else if (editTool === 'f') editTool = 'b'; else if (editTool === 'b') editTool = 'c'; redrawEdit();
}
function redrawEdit() { const k = map && { c: map.c, s: map.scale, r: map.rot }; render(); if (k && map) { map.c = k.c; map.scale = k.s; map.rot = k.r; map.pendingFit = null; map.draw(); } }
async function loadOSM() {
  const c = course(editCourse); let box = c.region; busy = 'Searching OpenStreetMap…'; redrawEdit();
  try {
    if (!box) box = await searchPlace(c.name) ?? (freshMe() && { s: me.lat - .05, n: me.lat + .05, w: me.lon - .05, e: me.lon + .05 }); if (!box) throw new Error(`No place called "${c.name}" was found.`);
    const list = (await findCourses(box)).filter(x => x.box || x.center); busy = ''; redrawEdit(); if (!list.length) throw new Error('No golf courses are mapped here. Place the points by hand.');
    const score = x => c.match && new RegExp(c.match, 'i').test(x.name) ? 0 : 1; list.sort((a, b) => score(a) - score(b)); loadOSM.list = list;
    dialog(`<h2>Which one is it?</h2><p>Choose the outline for ${esc(c.name)}.</p>${list.slice(0, 12).map((x, i) => btn('osmpick', esc(x.name), 'wide', `data-v="${i}"`)).join('')}${btn('close', 'Cancel', 'wide')}`);
  } catch (e) { busy = ''; redrawEdit(); toast(e.name === 'TimeoutError' || e instanceof TypeError ? "The map service didn't answer. Try again on a better signal." : e.message, 1); }
}
async function useOSM(x) {
  const c = course(editCourse); close(); busy = `Loading ${x.name}…`; redrawEdit(); x.box ??= { s: x.center.lat - .015, n: x.center.lat + .015, w: x.center.lon - .015, e: x.center.lon + .015 };
  try {
    const geo = await loadHoles(x, c), o = own(c.id), n = Object.keys(geo).length; o.center = x.center; o.geo ??= {}; let kept = 0;
    for (const [i, g] of Object.entries(geo)) { if (o.geo[i]?.src === 'hand') { kept++; continue; } o.geo[i] = g; if (c.custom && g.par) o.par[i] = g.par; if (c.custom && g.si) o.si[i] = g.si; }
    keep(); busy = ''; map = null; render(); const odd = Object.keys(geo).filter(i => warn(course(c.id), +i)).map(i => +i + 1);
    dialog(`<h2>${n} of 18 holes found</h2><p>${n === 0 ? 'This course has an outline but no holes on the map. Place the points by hand.' : n < 18 ? 'Place the missing holes by hand.' : 'Every hole has a tee and a green.'}${kept ? ` ${kept} you placed yourself were kept.` : ''}</p>${odd.length ? `<p class="alert">Check hole${odd.length > 1 ? 's' : ''} ${odd.join(', ')}. The mapped length doesn't match the card.</p>` : ''}${btn('close', 'OK', 'go wide')}`);
  } catch (e) { busy = ''; redrawEdit(); toast("The holes didn't load. Try again in a minute.", 1); }
}

// ---------- actions ----------
const clubGrid = (a, cur, k) => `<div class="holes clubs2">${CLUBS.map(c => `<button data-act="${a}" data-v="${c}" ${k == null ? '' : `data-k="${k}"`} ${c === cur ? 'aria-current="true"' : ''}>${c}</button>`).join('')}</div>`;
/** Redraws the start form without losing what is typed. */
function keepForm() { const ids = ['#st-tee', '#st-hole', '#st-date', '#st-hcp'], v = ids.map(i => $(i)?.value), y = scrollY; render(); ids.forEach((i, k) => { if ($(i) && v[k] != null) $(i).value = v[k]; }); scrollTo(0, y); }
async function photos(c) { if (c.newer || set.saved?.[c.id] || !navigator.serviceWorker?.controller || !navigator.onLine) return; const g = Object.values(c.geo ?? {}).filter(x => x.tee && x.green?.c); if (g.length && await savePhotos(g)) { (set.saved ??= {})[c.id] = Date.now(); keep(); toast('Photos for this course are saved for holes with no signal.'); } }
const H = () => db.live.holes[hole];
const act = {
  tab(v) { tab = v; if (v === 'play' && db.live) hole = db.live.at ?? 0; render(); },
  begin() { const b = +$('#w-best').value, g = +$('#w-goal').value; set.best = b >= 55 ? b : null; set.goal = g >= 60 && g <= 130 ? g : 89; set.units = $('#w-units').value; set.started = true; keep(); navigator.storage?.persist?.(); render(); },
  newgoal() { set.goal = T.best(db.rounds, set.best) - 2; keep(); render(); },
  start() { const c = course(startForm.c), t = c.tees[+$('#st-tee').value]; hole = +$('#st-hole').value; set.hcp = $('#st-hcp') && $('#st-hcp').value !== '' ? Math.round(+$('#st-hcp').value) : set.hcp; db.live = { players: db.friends.filter(f => startForm.f.has(f.name)).map(f => newPlayer(f.name, f.hcp)), hcp: set.hcp, id: uid(), date: $('#st-date').value || today(), courseId: c.id, courseName: c.name, tee: t.name, cr: t.cr ?? null, slope: t.slope ?? null, par: [...c.par], si: [...c.si], len: [...t.len], holes: Array.from({ length: 18 }, S.blankHole), shots: [], marks: [], at: hole }; pane = geoOf(c.id, hole)?.green?.c ? 'map' : 'score'; keep(); render(); photos(c); },
  pickfriend(v) { const n = db.friends[+v].name; startForm.f.has(n) ? startForm.f.delete(n) : startForm.f.add(n); keepForm(); },
  newfriend() { dialog(`<h2>Add a friend</h2><label>Name<input id="f-n" maxlength="30" autocomplete="off"></label><label>Course handicap, if you want net scores<input id="f-h" type="number" inputmode="numeric" min="-10" max="54"></label>${btn('savefriend', 'Add', 'go wide')}${btn('close', 'Cancel', 'wide')}`); },
  savefriend() {
    const n = $('#f-n').value.trim(), h = $('#f-h').value.trim(), k = h === '' ? null : +h; if (!n) { toast('Type a name first.', 1); return; } if (k != null && !(Number.isInteger(k) && k >= -10 && k <= 54)) { toast('The handicap has to be a whole number up to 54.', 1); return; }
    const old = db.friends.find(f => f.name.toLowerCase() === n.toLowerCase()), f = old ?? { name: n, hcp: k }; if (old) { if (k != null) old.hcp = k; } else db.friends.push(f);
    if (db.live) { const ps = db.live.players ??= []; if (ps.some(p => p.name === f.name)) { toast(`${f.name} is already in this round.`); return; } if (ps.length >= 7) { toast('That is the most friends one round can hold.', 1); return; } ps.push(newPlayer(f.name, f.hcp)); keep(); close(); render(); return; }
    (startForm.f ??= new Set()).add(f.name); keep(); close(); keepForm();
  },
  fs(v, e) { const p = db.live.players[+e.dataset.k], s = p.scores[hole]; p.scores[hole] = s == null ? db.live.par[hole] : Math.max(1, Math.min(30, s + +v)); soft(); },
  layups() {
    const g = geoOf(db.live.courseId, hole), a = from(g); if (!a) { toast('Waiting for your position.'); return; } const d = dist(a.p, g.green.c), c = LAY.filter(m => d > (set.units === 'yd' ? m * YD : m) + 30);
    dialog(`<h2>Where to next?</h2><p>${c.length ? 'Pick how far you want left to the hole. You can also drag the ring on the map.' : 'You are close enough to go for the green.'}</p><div class="chips">${c.map(m => `<button data-act="lay" data-v="${m}">${m} ${u()} left</button>`).join('')}</div>${btn('lay', 'Straight at the green', 'go wide', 'data-v="0"')}${btn('close', 'Cancel', 'wide')}`);
  },
  lay(v) { close(); const g = geoOf(db.live.courseId, hole), a = from(g); if (!a) return; target = +v ? layup(g, a, set.units === 'yd' ? +v * YD : +v) ?? target : { ...g.green.c }; live.mine = true; live(); },
  scoredue(v) { act.hole(+v - hole); act.pane('score'); },
  pane(v) { pane = v; render(); scrollTo(0, 0); },
  hole(v, e, auto) { moving = null; holed = slept = false; stops.clear(); byHand = auto || !hereMe() ? null : { lat: me.lat, lon: me.lon }; hole = (hole + +v + 18) % 18; db.live.at = hole; keep(); render(); scrollTo(0, 0); },
  next() { if (H().score == null) { toast('Enter a score first.'); return; } const r = db.live; if (r.holes.every(h => h.score != null)) { act.finish(); return; } pane = geoOf(r.courseId, (hole + 1) % 18)?.green?.c ? 'map' : 'score'; act.hole(1); },
  put(v, e) { const k = e.dataset.k, h = H(), x = ['score', 'putts', 'around', 'sand'].includes(k) ? +v : v; h[k] = h[k] === x ? null : x; if (k === 'around' && (h.around == null || h.sand > h.around || h.around === 0)) h.sand = h.around === 0 ? 0 : null; if (k === 'score' || k === 'putts') h.gir = null; soft(); },
  bump(v) { const h = H(); h.score = Math.max(1, Math.min(30, (h.score ?? db.live.par[hole]) + +v)); h.gir = null; soft(); },
  putt(v) { const h = H(); h.putts = Math.max(0, Math.min(15, h.putts + +v)); h.gir = null; soft(); },
  gir() { const h = H(); h.gir = !S.gir(h, db.live.par[hole]); soft(); },
  pen(v) { const h = H(); if (v === 'none') h.pen = h.pen && !S.penStrokes(h.pen) ? null : { drop: 0, ob: 0, other: 0 }; else { h.pen ??= { drop: 0, ob: 0, other: 0 }; h.pen[v] = (h.pen[v] + 1) % 5; } soft(); },
  clear() { db.live.holes[hole] = S.blankHole(); soft(); },
  card() { const r = db.live; dialog(`<h2>${esc(r.courseName)}</h2><p>${esc(r.tee)} tees</p>${cardTable(r, S.personalPar(r.par, r.si, S.targetFor(S.sum(r.par), set.goal)))}<div class="holes">${r.par.map((_, i) => `<button data-act="jump" data-v="${i}" ${i === hole ? 'aria-current="true"' : ''}>${i + 1}</button>`).join('')}</div>${boardTable(r)}${btn('newfriend', 'Add a friend', 'wide')}${btn('close', 'Close', 'wide')}`); },
  jump(v) { close(); act.hole(+v - hole); },
  finish() {
    const r = db.live, t = S.roundTotals(r), bad = r.holes.map((h, i) => S.check(h) ? i + 1 : 0).filter(Boolean);
    if (!t.holes) { dialog(`<h2>No scores yet</h2><p>Leave this round?</p>${btn('discard', 'Delete this round', 'danger wide')}${btn('close', 'Keep playing', 'go wide')}`); return; }
    dialog(`<h2>${t.score} (${over(t.over)})</h2><p>${t.full ? 'All 18 holes are in.' : `${t.holes} holes are in. Only full rounds count toward your best score and patches.`}</p>${bad.length ? `<p class="alert">Check hole${bad.length > 1 ? 's' : ''} ${bad.join(', ')}. The numbers don't add up.</p>` : ''}${boardTable(r)}${btn('savefinal', 'Save round', 'go wide')}${btn('close', 'Keep playing', 'wide')}${btn('askdiscard', 'Delete this round', 'danger wide')}`);
  },
  savefinal() { const r = db.live, was = T.milestones(db.rounds, set.goal).filter(m => m.done).map(m => m.id), b = T.best(db.rounds, set.best); delete r.at; delete r.cardTotal; db.rounds.push(r); db.live = null; keep(); close(); openRound = r.id; tab = 'round'; render(); const won = T.milestones(db.rounds, set.goal).filter(m => m.done && !was.includes(m.id)), nb = T.best(db.rounds, set.best); if (won.length || (b != null && nb < b)) dialog(`<div class="party">${patch(won.at(-1)?.id ?? 'goal', true, won.length ? set.goal : nb)}<h2>${nb < (b ?? 0) ? 'New best: ' + nb : 'Patch won'}</h2>${won.map(w => `<p>${w.name}</p>`).join('')}${btn('close', 'Nice', 'go wide')}</div>`); },
  askdiscard() { dialog(`<h2>Delete this round?</h2><p>Its scores can't be brought back.</p>${btn('discard', 'Delete it', 'danger wide')}${btn('close', 'Keep it', 'go wide')}`); },
  discard() { db.live = null; keep(); close(); tab = 'home'; render(); },
  close, round(v) { openRound = v; tab = 'round'; render(); },
  reopen() { const i = db.rounds.findIndex(x => x.id === openRound); db.live = { ...db.rounds[i], at: 0 }; db.rounds.splice(i, 1); hole = 0; pane = 'score'; tab = 'play'; keep(); render(); toast('Finish the round again to save your changes.'); },
  delround() { dialog(`<h2>Delete this round?</h2><p>It can't be brought back unless it is in a backup.</p>${btn('delyes', 'Delete it', 'danger wide')}${btn('close', 'Keep it', 'go wide')}`); },
  delyes() { const i = db.rounds.findIndex(x => x.id === openRound); if (i >= 0) db.rounds.splice(i, 1); keep(); close(); tab = 'stats'; render(); },
  totals() { dialog(`<h2>Old round</h2><label>Course<select id="t-c">${courses().map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select></label><label>Date<input type="date" id="t-d" value="${today()}" max="${today()}"></label><label>Total score<input id="t-s" type="number" inputmode="numeric"></label><label>Putts<input id="t-p" type="number" inputmode="numeric"></label><label>Greens hit<input id="t-g" type="number" inputmode="numeric"></label><label>Fairways hit<input id="t-f" type="number" inputmode="numeric"></label><label>Penalties<input id="t-x" type="number" inputmode="numeric"></label>${btn('savetotals', 'Save', 'go wide')}${btn('close', 'Cancel', 'wide')}`); },
  savetotals() { const n = (id, lo, hi) => { const v = $(id).value.trim(); return v === '' ? null : Number.isInteger(+v) && +v >= lo && +v <= hi ? +v : NaN; }, s = n('#t-s', 54, 200), o = [n('#t-p', 0, 80), n('#t-g', 0, 18), n('#t-f', 0, 18), n('#t-x', 0, 40)], c = course($('#t-c').value); if (!s || o.some(Number.isNaN) || !$('#t-d').value) { toast('Check the numbers. The total score is for 18 holes.', 1); return; } db.rounds.push({ id: uid(), kind: 'totals', date: $('#t-d').value, courseId: c.id, courseName: c.name, parTotal: S.sum(c.par), totals: { score: s, putts: o[0], gir: o[1], fir: o[2], pens: o[3] } }); keep(); close(); tab = 'stats'; render(); },
  mode() { set.map = set.map === 'sat' ? 'pixel' : 'sat'; keep(); render(); },
  refit() { const g = geoOf(db.live.courseId, hole), a = from(g); if (a) map.fit(a.p, g.green.c); },
  markgreen() { gps(true); const p = freshMe(); if (!p) { toast('Waiting for your position. Try again in a few seconds.'); return; } if (p.acc > 15) { toast(`GPS is only accurate to ${Math.round(p.acc)} m. Wait a moment and try again.`, 1); return; } setGeo(db.live.courseId, hole, g => { g.green = { c: { lat: p.lat, lon: p.lon } }; }); render(); },
  shotedit(v) { const l = legs(db.live, hole)[+v]; dialog(`<h2>Shot ${+v + 1}: ${D(l.m)} ${u()}</h2>${clubGrid('shotclub', l.club, v)}${btn('shotmove', 'Move where it landed', 'wide', `data-v="${v}"`)}${btn('shotdrop', 'Delete this shot', 'danger wide', `data-v="${v}"`)}${btn('close', 'Done', 'go wide')}`); },
  shotclub(v, e) { const r = db.live; marksOn(r, hole)[+e.dataset.k].club = v; r.shots = derive(r); keep(); close(); refreshShots(); live(); },
  shotmove(v) { moving = +v + 1; close(); scrollTo(0, 0); toast('Tap the map where the ball landed.'); },
  shotdrop(v) { drop(db.live, hole, +v); target = null; live.mine = false; keep(); close(); refreshShots(); live(); },
  drill(v) { const d = DRILLS[v]; dialog(`<h2>${d.name}</h2><label>Result, ${d.unit}<input id="d-s" type="number" inputmode="numeric" min="0" max="${d.max}"></label>${btn('savedrill', 'Save', 'go wide', `data-v="${v}"`)}${btn('close', 'Cancel', 'wide')}`); },
  savedrill(v) { const t = $('#d-s').value.trim(), s = +t; if (t === '' || !Number.isInteger(s) || s < 0 || s > DRILLS[v].max) { toast(`Enter a number from 0 to ${DRILLS[v].max}.`, 1); return; } db.drills.push({ id: uid(), drill: v, date: today(), score: s }); keep(); close(); render(); },
  async backup() { const name = `break90-backup-${today()}.json`, f = new File([backup()], name, { type: 'application/json' }); try { if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }); else { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); } set.lastBackup = Date.now(); keep(); render(); } catch (e) { if (e.name !== 'AbortError') toast("The backup didn't save. Try again.", 1); } },
  load() { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { try { const r = restore(await i.files[0].text()); keep(); render(); toast(`${r.added} round${r.added === 1 ? '' : 's'} added${r.skipped ? `, ${r.skipped} already here` : ''}.`); } catch (e) { toast(e instanceof SyntaxError ? "That file can't be read." : e.message, 1); } }; i.click(); },
  edit(v) { editCourse = v; edit = db.live?.courseId === v ? hole : 0; editTool = 'tee'; tab = 'edit'; render(); },
  cardedit(v) { editCourse = v; cardEdit.t = 0; tab = 'card'; render(); },
  doneedit() { tab = db.live ? 'play' : 'setup'; render(); },
  ehole(v) { edit = (edit + +v + 18) % 18; editTool = 'tee'; render(); },
  tool(v) { editTool = v; redrawEdit(); }, zin() { map.zoom(1.6); }, zout() { map.zoom(1 / 1.6); },
  locate() { const p = freshMe(); p ? map.look(p, 300) : toast(gpsNote || 'Waiting for your position.'); },
  here() { const p = freshMe(); if (!p || p.acc > 15) { toast(p ? `GPS is only accurate to ${Math.round(p.acc)} m. Wait a moment.` : gpsNote || 'Waiting for your position.', 1); return; } place({ lat: p.lat, lon: p.lon }); },
  cleargeo() { const o = own(editCourse); if (o.geo) delete o.geo[edit]; editTool = 'tee'; keep(); redrawEdit(); },
  osm: loadOSM, osmpick(v) { useOSM(loadOSM.list[+v]); },
  newcourse() { dialog(`<h2>New course</h2><label>Name<input id="n-c" maxlength="60" placeholder="For example Mount Edgecombe"></label>${btn('addcourse', 'Add', 'go wide')}${btn('close', 'Cancel', 'wide')}`); },
  addcourse() { const n = $('#n-c').value.trim(); if (!n) return; const id = 'c-' + uid(); db.courses[id] = blankCourse(id, n); keep(); close(); act.cardedit(id); },
  delcourse() { delete db.courses[editCourse]; startForm.c = null; keep(); tab = 'setup'; render(); },
  resetcard() { const o = db.courses[editCourse]; if (o) for (const k of ['par', 'si', 'tees']) delete o[k]; keep(); render(); }
};
/** Redraws after a tap on the score screen and keeps your place. */
function soft() { keep(); const y = scrollY; render(); scrollTo(0, y); }
function cardCopy() { const o = own(editCourse), c = course(editCourse); o.par ??= [...c.par]; o.si ??= [...c.si]; o.tees ??= structuredClone(c.tees); return o; }
const change = {
  startcourse(v) { startForm.c = v; render(); }, statcourse(v) { statCourse = v; const y = scrollY; render(); scrollTo(0, y); },
  club(v) { H().club = v || null; keep(); }, putt1(v) { H().putt1 = v === '' || !(+v >= 0) ? null : +v; keep(); }, note(v) { H().note = v; keep(); },
  goal(v) { if (+v >= 60 && +v <= 130) { set.goal = Math.round(+v); keep(); } else { toast('Pick a target from 60 to 130.', 1); render(); } }, best(v) { set.best = +v >= 55 ? Math.round(+v) : null; keep(); }, units(v) { set.units = v; keep(); soft(); }, theme(v) { set.theme = v; keep(); soft(); },
  awake(v) { set.awake = v === 'on'; keep(); awake(); },
  key(v) { set.key = v.trim(); if (set.key) set.map = 'sat'; tileFail.done = false; keep(); toast(set.key ? 'Key saved on this phone.' : 'Key removed.'); },
  clubm(v, e) { const m = +v; if (m > 0) set.clubs[e.dataset.k] = set.units === 'yd' ? m * YD : m; else delete set.clubs[e.dataset.k]; keep(); },
  cname(v) { if (v.trim()) { own(editCourse).name = v.trim(); keep(); } }, ctee(v) { cardEdit.t = +v; render(); },
  cr(v) { cardCopy().tees[cardEdit.t].cr = +v || null; keep(); }, slope(v) { const n = +v; if (v !== '' && (n < 55 || n > 155)) { toast('Slope runs from 55 to 155.', 1); render(); return; } cardCopy().tees[cardEdit.t].slope = n || null; keep(); },
  cpar(v, e) { if (![3, 4, 5, 6].includes(+v)) { toast('Par has to be 3, 4, 5 or 6.', 1); soft(); return; } cardCopy().par[+e.dataset.k] = +v; keep(); },
  csi(v, e) { if (!(Number.isInteger(+v) && +v >= 1 && +v <= 18)) { toast('The index has to be 1 to 18.', 1); soft(); return; } const o = cardCopy(); o.si[+e.dataset.k] = +v; keep(); if (new Set(o.si).size < 18) toast('Two holes now share an index. Change the other one too.'); },
  clen(v, e) { cardCopy().tees[cardEdit.t].len[+e.dataset.k] = +v > 0 ? (set.units === 'yd' ? Math.round(+v * YD) : Math.round(+v)) : null; keep(); }
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) act[b.dataset.act](b.dataset.v, b); });
document.addEventListener('change', e => { const k = e.target.dataset.ch; if (k) change[k](e.target.value, e.target); });
if (db.live) hole = db.live.at ?? 0;
render();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had) return; if (db.live || $('#dlg').open || tab !== 'home') toast('The app was updated. Close it and open it again to see the changes.'); else location.reload(); });
}
