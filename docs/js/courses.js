// Cards published online in yards (GolfPass). Par and stroke index match Hole19 for all four courses.
import { HOLES } from './holes.js';
const n = s => s.split(' ').map(Number);
const m = s => n(s).map(y => Math.round(y * 0.9144));
const REGION = { s: -29.62, w: 31.1, n: -29.42, e: 31.3 };
export const BUILTIN = [
  { id: 'umhlali', name: 'Umhlali Country Club', match: 'umhlali', region: REGION,
    par: n('4 4 4 3 5 3 4 4 4 5 3 4 5 4 4 4 4 3'), si: n('16 2 8 4 14 18 10 12 6 7 9 3 15 13 1 17 5 11'),
    tees: [
      { name: 'Yellow', cr: 72.5, slope: 129, len: m('328 433 413 198 536 152 357 406 374 535 188 402 476 306 421 354 421 199') },
      { name: 'White', cr: 71.0, slope: 126, len: m('306 407 399 174 514 144 338 372 370 519 170 383 457 301 404 339 397 175') },
      { name: 'Blue', cr: 69.1, slope: 125, len: m('291 398 389 147 422 137 328 366 364 513 161 370 399 291 388 335 342 170') },
      { name: 'Red', cr: 66.4, slope: 125, len: m('269 376 335 136 416 130 308 314 330 463 150 335 394 253 315 293 338 164') }],
    note: 'Two websites list different slope ratings for Umhlali, so check them at the club before trusting the handicap estimate.' },
  { id: 'simbithi', name: 'Simbithi Country Club', match: 'simbithi', region: REGION,
    par: n('3 3 4 3 3 3 4 3 3 3 3 5 3 4 3 3 3 4'), si: n('18 6 10 12 2 14 16 8 4 9 17 3 11 1 7 13 15 5'),
    tees: [
      { name: 'Yellow', len: m('128 162 373 156 213 153 297 173 179 190 175 526 176 453 224 141 95 442') },
      { name: 'White', len: m('110 135 355 143 190 130 289 171 175 183 161 516 172 420 210 119 90 424') },
      { name: 'Blue', len: m('108 118 342 135 178 121 272 167 168 166 155 475 163 327 190 102 83 372') },
      { name: 'Red', len: m('103 109 329 119 159 117 261 162 153 151 149 464 156 322 141 97 72 341') }],
    note: 'A third website lists different stroke indexes. From the Blue tee, hole 14 is 299 m on one website and 360 m on another.' },
  { id: 'zimbali-lakes', name: 'Zimbali Lakes', newer: true, match: 'zimbali.*lake', region: REGION,
    par: n('4 4 5 3 4 4 3 5 4 4 4 4 5 3 4 5 3 4'), si: n('5 13 1 15 17 7 11 3 9 18 2 16 4 6 14 10 8 12'),
    tees: [
      { name: 'Big Easy (yellow)', len: m('455 329 582 174 371 410 194 547 371 290 431 282 530 192 335 528 180 382') },
      { name: 'Fish Eagle (white)', len: m('429 304 544 164 342 381 175 515 344 266 395 256 494 167 322 474 166 355') },
      { name: 'Tatali (blue)', len: m('383 244 507 149 308 340 149 480 318 238 366 225 455 140 297 424 147 332') },
      { name: 'The Dove (red)', len: m('361 215 445 138 280 323 124 467 301 201 337 198 425 110 290 411 106 306') }] },
  { id: 'zimbali-cc', name: 'Zimbali Country Club', match: 'zimbali', region: REGION,
    par: n('4 4 5 4 3 5 4 4 3 4 3 5 4 3 4 4 5 4'), si: n('6 18 14 2 16 8 4 10 12 7 13 5 9 17 1 11 15 3'),
    tees: [
      { name: 'Yellow', len: m('417 360 523 447 209 499 395 405 240 404 209 575 412 174 434 405 482 484') },
      { name: 'White', len: m('396 332 500 435 183 488 366 382 211 382 183 547 393 148 389 376 455 454') },
      { name: 'Blue', len: m('361 306 475 408 159 459 350 350 179 343 155 519 363 138 346 348 416 422') },
      { name: 'Red', len: m('317 265 410 359 159 422 325 317 142 338 151 448 313 119 324 257 416 359') }] }
];
const ll = ([lat, lon]) => ({ lat, lon }), made = {};
const mid = g => { let s = 0, x = 0, y = 0; const [o] = g; g.forEach((a, i) => { const b = g.at(i - 1), k = (b[1] - o[1]) * (a[0] - o[0]) - (a[1] - o[1]) * (b[0] - o[0]); s += k; x += (a[1] + b[1] - 2 * o[1]) * k; y += (a[0] + b[0] - 2 * o[0]) * k; }); return { lat: o[0] + y / 3 / s, lon: o[1] + x / 3 / s }; };
/** Map points that come with the app, by hole. */
export const builtinGeo = id => made[id] ??= Object.fromEntries((HOLES[id] ?? []).map((h, i) => { const tee = ll(h.t), c = mid(h.g); return [i, { src: h.s, tee, green: { c, poly: h.g.map(ll) }, line: [tee, ...h.l.map(ll), c], fair: h.f.map(f => f.map(ll)), haz: [...h.b.map(p => ({ kind: 'bunker', poly: p.map(ll) })), ...h.w.map(p => ({ kind: 'water', poly: p.map(ll) }))] }]; }));
export const blankCourse = (id, name) => ({ id, name, custom: true, par: Array(18).fill(4), si: Array.from({ length: 18 }, (_, i) => i + 1), tees: [{ name: 'My tee', len: Array(18).fill(null) }] });
