// A simulated walk down Umhlali 1 and on to the second tee. Run with: NODE_PATH=$(npm root -g) node tests/walk.cjs
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const root = path.join(__dirname, '../docs'), out = process.env.SHOTS || '/tmp/shots', types = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', png: 'image/png' }; fs.mkdirSync(out, { recursive: true });
const srv = http.createServer((q, r) => { let f = path.join(root, q.url.split('?')[0]); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': types[f.split('.').pop()] || 'text/plain' }); r.end(b); }); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const b = await chromium.launch(), { defaultBrowserType, ...ip } = devices['iPhone 15 Pro'], cx = await b.newContext({ ...ip, serviceWorkers: 'block' }), p = await cx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await cx.route(/aerial\.openstreetmap/, q => { const f = process.env.TILES && path.join(process.env.TILES, new URL(q.request().url()).pathname.split('/').slice(-3).join('_')); return f && fs.existsSync(f) ? q.fulfill({ contentType: 'image/jpeg', body: fs.readFileSync(f) }) : q.abort(); }); await cx.route(/open-meteo/, q => q.abort());
  await p.clock.install({ time: new Date('2027-01-02T06:00:00Z') });
  await p.addInitScript(() => {
    let id = 0; const W = new Map(); window.T = { cur: null, polls: 0, locks: 0, hidden: false, emit() { if (T.cur) for (const f of W.values()) f({ coords: T.cur }); }, get watches() { return W.size; } };
    Object.defineProperty(navigator, 'geolocation', { value: { watchPosition(f) { W.set(++id, f); return id; }, clearWatch(i) { W.delete(i); }, getCurrentPosition(f) { T.polls++; if (T.cur) f({ coords: T.cur }); } } });
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => { T.locks++; const l = { released: false, release: async () => { l.released = true; } }; T.lock = l; return l; } } });
    Object.defineProperty(document, 'hidden', { get: () => T.hidden });
  });
  const { builtinGeo } = await import('../docs/js/courses.js'), { dist, along, greenDistances } = await import('../docs/js/geo.js'), U = builtinGeo('umhlali'), g = U[0], c = g.green.c;
  let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647 - .5; let here = g.tee, real;
  const fix = async (q, acc = 5) => { real = { lat: q.lat + rnd() * 3 / 111000, lon: q.lon + rnd() * 3 / 97000 }; await p.evaluate(([a, o, r]) => { T.cur = { latitude: a, longitude: o, accuracy: r }; T.emit(); }, [real.lat, real.lon, acc]); await p.clock.runFor(1000); };
  const stand = async (s, q = here) => { here = q; for (let i = 0; i < s; i++) await fix(q); }, walk = async q => { const a = here, n = Math.ceil(dist(a, q) / 4); for (let i = 1; i <= n; i++) await fix(along(a, q, i / n)); here = q; };
  const hide = async h => { await p.evaluate(h => { T.hidden = h; if (h && T.lock) T.lock.released = true; document.dispatchEvent(new Event('visibilitychange')); }, h); await p.clock.runFor(100); };
  const live = () => p.evaluate(() => JSON.parse(localStorage['break90.v1']).live), tap = (a, v) => p.locator(`[data-act="${a}"]${v == null ? '' : `[data-v="${v}"]`}:visible`).first().click();
  const num = async () => +(await p.locator('#dist b').innerText()).match(/\d+/)[0];
  await p.goto(`http://localhost:${srv.address().port}/`); await tap('begin'); await tap('tab', 'play'); await tap('start'); await p.clock.runFor(500);
  assert.equal(await p.evaluate(() => T.locks), 1, 'screen kept awake'); assert.equal(await p.evaluate(() => T.watches), 1);
  await stand(20, g.tee); assert.equal((await live()).marks.length, 1, 'tee start'); assert.equal(await p.getByText('My ball is here').count(), 0);
  // every step shows the distance from where the phone is
  const s1 = along(g.line[1], g.line[2], .3); const a0 = here; for (let i = 1; i <= 8; i++) { await fix(along(a0, s1, i / 8)); assert.ok(Math.abs(await num() - dist(real, c)) <= .51, `step ${i}`); } here = s1;
  await stand(14); let r = await live(); assert.equal(r.marks.length, 2); assert.ok(Math.abs(dist(r.marks[1].p, s1) ) < 2); assert.deepEqual(r.shots, [], 'no club, so club distances stay clean'); await p.screenshot({ path: `${out}/20-walk.png` });
  // a short look mid fairway is not a shot; a rough fix is not either
  const mid = along(s1, c, .3); await walk(mid); await stand(6); await walk(along(s1, c, .36)); for (let i = 0; i < 12; i++) await fix(here, 35); assert.equal((await live()).marks.length, 2);
  // phone locked: nothing is followed, then it finds you again by itself
  await hide(true); assert.equal(await p.evaluate(() => T.watches), 0); const s2 = along(s1, c, .8); here = s2; await p.clock.runFor(60000); await hide(false); assert.equal(await p.evaluate(() => T.watches), 1); assert.equal(await p.evaluate(() => T.locks), 2);
  await stand(7); assert.ok(Math.abs(await num() - dist(real, c)) <= .51); await hide(true); assert.equal((await live()).marks.length, 3, 'a seven second look at the ball counts'); await hide(false); await stand(15); assert.equal((await live()).marks.length, 3, 'same ball, same mark');
  // silent GPS: still from you, with polling
  const n0 = await p.evaluate(() => { const x = T.cur; T.keep = x; T.cur = null; return T.polls; }); await p.clock.runFor(40000); assert.match(await p.locator('#dist').innerText(), /from you/); assert.ok(await p.evaluate(() => T.polls) > n0); assert.match(await p.locator('#gpsline').innerText(), /last one/); await p.clock.runFor(100000); assert.match(await p.locator('#dist').innerText(), /last stop/);
  await walk(c); await stand(15); r = await live(); assert.equal(r.marks.length, 4); await walk(along(c, s2, .1)); await stand(15); assert.equal((await live()).marks.length, 4, 'putting adds nothing');
  // club by choice, then the next tee with no tap
  await tap('shotedit', 0); await tap('shotclub', 'Driver'); assert.equal((await live()).shots[0].m, Math.round(dist(r.marks[0].p, r.marks[1].p)));
  await walk(U[1].tee); r = await live(); assert.equal(r.at, 1); assert.ok(Math.abs(await num() - dist(real, U[1].green.c)) <= .51); assert.match(await p.locator('#toast').textContent(), /Hole 2. Hole 1 still needs a score/); await stand(12); assert.equal((await live()).marks.filter(m => m.hole === 1).length, 1); await p.clock.runFor(4000); await p.screenshot({ path: `${out}/21-next.png`, fullPage: true });
  await tap('scoredue'); await tap('put', 5); await tap('next'); assert.equal((await live()).at, 1); assert.equal((await live()).holes[0].score, 5);
  // turning back by hand is respected
  await tap('hole', -1); await stand(12); assert.equal((await live()).at, 0); await tap('tab', 'home'); await p.clock.runFor(100); assert.equal(await p.evaluate(() => T.lock.released), true); assert.equal(await p.evaluate(() => T.watches), 0);
  assert.deepEqual(errs, []); await b.close(); srv.close(); console.log('WALK PASS');
})().catch(e => { console.error('WALK FAIL', e.stack.slice(0, 1200)); process.exit(1); });
