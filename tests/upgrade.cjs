// Saves data with an older copy of the site, swaps in this one, and checks nothing is lost.
// node tests/upgrade.cjs <path to the older docs folder>
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const now = path.join(__dirname, '../docs'); let root = path.resolve(process.argv[2]);
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0], f = path.join(root, u.endsWith('/') ? u + 'index.html' : u); fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': T[path.extname(f)] ?? 'text/plain', 'cache-control': 'no-cache' }); r.end(e ? '' : b); }); });
(async () => {
  await new Promise(k => srv.listen(0, k)); const url = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 393, height: 852 } }), errors = [];
  p.on('pageerror', e => errors.push(e.message));
  const read = () => p.evaluate(() => JSON.parse(localStorage.getItem('break90.v1')));
  await p.goto(url); await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500);
  const holes = Array.from({ length: 18 }, () => ({ score: 5, putts: 2 }));
  const old = { rounds: [{ id: 'keep1', date: '2026-12-30', course: 'umhlali', courseId: 'umhlali', courseName: 'Umhlali Country Club', par: Array(18).fill(4), si: Array.from({ length: 18 }, (_, i) => i + 1), holes, shots: [{ club: 'GW', m: 117 }] }], settings: { theme: 'night', goal: 89, best: 90, clubs: { '7i': 165, GW: 117 } } };
  await p.evaluate(o => { const d = JSON.parse(localStorage.getItem('break90.v1') ?? '{}'); localStorage.setItem('break90.v1', JSON.stringify({ v: 1, courses: {}, drills: [], live: null, ...d, rounds: o.rounds, settings: { ...d.settings, ...o.settings } })); }, old);
  await p.reload(); await p.waitForTimeout(300); assert.equal(await p.getAttribute('html', 'data-theme'), 'night');
  root = now; let opens = 0;
  do { await p.reload(); await p.waitForTimeout(900); opens++; } while (opens < 4 && !(await p.$('#scene svg')));
  assert(await p.$('#scene svg'), 'new version never appeared'); assert.equal(await p.getAttribute('html', 'data-theme'), 'day');
  await p.click('#tabs button:last-child'); await p.selectOption('[data-ch=theme]', 'night'); await p.reload(); await p.waitForTimeout(300);
  assert.equal(await p.getAttribute('html', 'data-theme'), 'night', 'theme choice must stick');
  const d = await read(); assert.equal(d.rounds.length, 1); assert.deepEqual(d.rounds[0].holes, holes); assert.equal(d.rounds[0].shots[0].club, 'AW');
  assert.equal(d.settings.best, 90); assert.equal(d.settings.clubs['7i'], 165); assert.equal(d.settings.clubs.AW, 117); assert(!('GW' in d.settings.clubs));
  assert.deepEqual(errors, []); console.log('UPGRADE PASS, new version showed on open', opens); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
