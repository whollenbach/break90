// Run with: NODE_PATH=$(npm root -g) node tests/e2e.cjs
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const root = path.join(__dirname, '../docs'), out = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(out, { recursive: true });
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
const srv = http.createServer((q, r) => { let f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html'; fs.readFile(f, (e, b) => { r.writeHead(e ? 404 : 200, { 'content-type': types[f.split('.').pop()] || 'text/plain' }); r.end(b); }); });
(async () => {
  await new Promise(r => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch(), { defaultBrowserType, ...ip } = devices['iPhone 15 Pro'];
  const O = { lat: -29.5, lon: 31.2 }, at = (x, y) => ({ lat: O.lat + y / 110830, lon: O.lon + x / 96930 });
  const cx = await b.newContext({ ...ip, geolocation: { latitude: O.lat, longitude: O.lon, accuracy: 5 }, permissions: ['geolocation'] }), p = await cx.newPage(), errs = [];
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/favicon|503/.test(m.text()) && errs.push(m.text()));
  const way = (id, tags, pts) => ({ type: 'way', id, tags, geometry: pts }), box = (x, y, rx, ry) => Array.from({ length: 12 }, (_, i) => at(x + rx * Math.cos(i * Math.PI / 6), y + ry * Math.sin(i * Math.PI / 6)));
  const els = [way(1, { leisure: 'golf_course', name: 'Umhlali Country Club' }, box(400, 0, 4000, 4000))];
  for (let i = 0; i < 17; i++) { const x = i * 120, L = [300, 396, 378, 181, 490, 139, 326, 371, 342, 489, 172, 368, 435, 280, 385, 324, 385][i]; els.push(way(10 + i, { golf: 'hole', ref: '' + (i + 1), par: '4' }, [at(x, 0), at(x + 12, L * .6), at(x, L)]), way(100 + i, { golf: 'green' }, box(x, L, 13, 16)), way(200 + i, { golf: 'bunker' }, box(x + 22, L - 14, 7, 5)), way(300 + i, { golf: 'fairway' }, box(x + 6, L * .6, 18, L * .25))); }
  els.push(way(400, { natural: 'water' }, box(-30, 190, 16, 22)));
  await cx.route(/overpass/, r => { const q = decodeURIComponent(r.request().postData() || ''); r.fulfill({ json: { elements: /out\+?\s?tags|out tags/.test(q) ? [{ type: 'way', id: 1, tags: els[0].tags, center: O, bounds: { minlat: -29.54, maxlat: -29.46, minlon: 31.16, maxlon: 31.25 } }] : els }, headers: { 'access-control-allow-origin': '*' } }); });
  // Aerial tiles: real ones from a folder when TILES is set, otherwise a flat picture.
  const flat = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkWFH/HwAEhgJ/0mYdNgAAAABJRU5ErkJggg==', 'base64'); let tiles = 0, fail = 2;
  await cx.route(/aerial\.openstreetmap|arcgisonline/, q => { tiles++; if (fail-- > 0) return q.fulfill({ status: 503 }); const f = process.env.TILES && path.join(process.env.TILES, new URL(q.request().url()).pathname.split('/').slice(-3).join('_')); return q.fulfill({ contentType: 'image/png', body: f && fs.existsSync(f) ? fs.readFileSync(f) : flat }); });
  await cx.route(/open-meteo/, q => { const u = new URL(q.request().url()); assert.match(u.searchParams.get('latitude'), /^-29\.\d\d$/); q.fulfill({ json: { current: { wind_speed_10m: 18, wind_direction_10m: 225, wind_gusts_10m: 30 } }, headers: { 'access-control-allow-origin': '*' } }); });
  const { builtinGeo } = await import('../docs/js/courses.js'), { dist, greenDistances, } = await import('../docs/js/geo.js'), U = builtinGeo('umhlali');
  const go = async q => { await cx.setGeolocation({ latitude: q.lat, longitude: q.lon, accuracy: 5 }); await p.waitForTimeout(700); };
  const tap = (a, v) => p.locator(`[data-act="${a}"]${v == null ? '' : `[data-v="${v}"]`}:visible`).first().click();
  const put = (k, v) => p.locator(`[data-act=put][data-k=${k}][data-v="${v}"]`).click();
  const wide = async n => { const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(o <= 0, `${n} overflows by ${o}`); const small = await p.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 40 && !b.classList.contains('link')).map(b => b.textContent)); assert.deepEqual(small, [], n); };
  const shot = async (n, full) => { await p.waitForTimeout(250); await wide(n); await p.screenshot({ path: `${out}/${n}.png`, fullPage: !!full }); };
  await p.goto(url); await p.evaluate(() => document.fonts.ready); await shot('01-welcome');
  await p.fill('#w-best', '92'); await tap('begin'); await shot('02-home', 1);
  await tap('tab', 'play'); await p.selectOption('[data-ch=startcourse]', 'zimbali-lakes'); await shot('03-lakes'); await tap('edit'); await tap('osm'); await p.locator('[data-act=osmpick]').first().click(); await p.getByText('17 of 18 holes found').waitFor(); await shot('04-found'); await tap('close'); await shot('05-editor');
  // place hole 18 by hand
  await tap('ehole', -1); const c = await p.locator('#map').boundingBox(); for (const y of [.8, .35, .2]) await p.mouse.click(c.x + c.width / 2, c.y + c.height * y); await shot('06-hand');
  assert.ok(await p.evaluate(() => { const g = JSON.parse(localStorage['break90.v1']).courses['zimbali-lakes'].geo[17]; return g.tee && g.green.f && g.green.b && g.green.c; }));
  await tap('doneedit'); await p.setViewportSize({ width: 393, height: 790 }); await tap('tab', 'play'); await p.selectOption('[data-ch=startcourse]', 'umhlali'); await p.getByText('18 of 18 holes are on the map').waitFor();
  for (const [n, h] of [['Thabo', '12'], ['Jess', '']]) { await tap('newfriend'); await p.fill('#f-n', n); if (h) await p.fill('#f-h', h); await tap('savefriend'); } await p.fill('#st-hcp', '20'); await shot('03-start', 1);
  await go(U[0].tee); await p.selectOption('#st-tee', '1'); await tap('start'); await p.getByText('from you').waitFor(); await p.waitForTimeout(2500); await shot('07-map');
  const G = greenDistances(U[0].tee, U[0].green), d = await p.locator('#dist').innerText(); console.log('hole 1 tee, expected', G, 'shown', d.replace(/\n/g, ' | ')); assert.ok(d.includes('' + Math.round(G.c)) && d.includes('Back ' + Math.round(G.b)) && d.includes('Front ' + Math.round(G.f)));
  await p.getByText('km/h').waitFor(); assert.ok(tiles > 4);
  const mb = await p.locator('#map').boundingBox(); await tap('layups'); await shot('07-layup'); await tap('lay', '100'); await p.waitForTimeout(200);
  // dragging the ring from its edge moves it by the same amount, and both legs update
  const legs0 = await p.locator('#wind').innerText(), rx = mb.x + mb.width * .763, ry = mb.y + mb.height * .395; await p.mouse.move(rx, ry); await p.mouse.down(); await p.mouse.move(rx - 30, ry + 60, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(300); assert.notEqual(await p.locator('#wind').innerText(), legs0, 'target did not move'); await shot('07-dragged');
  // shot from the tee to a spot, by GPS
  const a = U[0].line[1]; await go(a); await tap('shot'); await tap('ballat', 'me'); const m1 = Math.round(dist(U[0].tee, a)); await p.getByText(`That shot went ${m1} m`).waitFor(); await shot('08-club'); await tap('mark', 'Driver'); await p.getByText(`${Math.round(dist(a, U[0].green.c))} m left to the hole`).first().waitFor(); await shot('08-approach', 1);
  // second shot placed on the map, then moved, then club changed
  await tap('shot'); await tap('ballat', 'target'); await tap('mark', '9 iron'); await p.getByText('On or near the green').waitFor(); assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage['break90.v1']).live.shots.map(s => s.club)), ['Driver', '9 iron']);
  await tap('shotedit', 1); await tap('shotclub', '8 iron'); await tap('shotedit', 1); await tap('shotmove'); await p.mouse.click(mb.x + mb.width * .7, mb.y + mb.height * .5); await p.waitForTimeout(300); const moved = await p.evaluate(() => JSON.parse(localStorage['break90.v1']).live); assert.equal(moved.shots[1].club, '8 iron'); assert.equal(moved.marks.length, 3);
  await tap('shotedit', 1); await tap('shotdrop'); assert.equal(await p.evaluate(() => JSON.parse(localStorage['break90.v1']).live.marks.length), 2);
  await tap('pane', 'score'); await put('score', 5); await put('putts', 2); await put('tee', 'L'); await put('app', 'S'); await put('around', 1); await put('sand', 0); await tap('pen', 'none'); await p.locator('[data-act=fs][data-k="0"][data-v="1"]').click(); await p.locator('[data-act=fs][data-k="1"][data-v="1"]').click(); await p.locator('[data-act=fs][data-k="1"][data-v="1"]').click(); await shot('09-score', 1);
  // reaching the next tee moves the round on
  await tap('pane', 'map'); await go(U[1].tee); await p.getByText('Hole 2').first().waitFor(); assert.equal(await p.evaluate(() => JSON.parse(localStorage['break90.v1']).live.at), 1); await p.waitForTimeout(1500); await shot('09-hole2'); const mb2 = await p.locator('#map').boundingBox(); await p.mouse.click(mb2.x + mb2.width * .62, mb2.y + mb2.height * .45); await p.waitForTimeout(300); await shot('09-hole2-moved'); await tap('mode'); await shot('09-hole2-drawn'); await tap('mode');
  await p.reload(); await tap('tab', 'play'); assert.equal(await p.evaluate(() => JSON.parse(localStorage['break90.v1']).live.holes[0].score), 5);
  await tap('pane', 'score'); for (let i = 1; i < 18; i++) { if (i > 1) { await p.locator('[data-act=hole][data-v="1"]').click(); } const par = [4, 4, 4, 3, 5, 3, 4, 4, 4, 5, 3, 4, 5, 4, 4, 4, 4, 3][i], g = i % 5 === 0; await put('score', g ? par : par + 1); await put('putts', 2); if (par > 3) await put('tee', g ? 'hit' : 'R'); await put('app', g ? 'hit' : 'S'); await put('around', g ? 0 : 1); await tap('pen', 'none'); }
  await tap('card'); await shot('10-card'); await tap('close'); await tap('next'); await shot('11-finish'); await tap('savefinal'); await p.waitForTimeout(600); await shot('12-trophy'); await tap('close'); await shot('13-round', 1);
  assert.equal(await p.evaluate(() => JSON.parse(localStorage['break90.v1']).rounds[0].holes.reduce((a, h) => a + h.score, 0)), 86); const sv = await p.evaluate(() => JSON.parse(localStorage['break90.v1']).rounds[0]); assert.equal(sv.players.length, 2); assert.equal(sv.players[1].scores[0], 5); assert.equal(sv.shots.length, 1); assert.equal(sv.marks.length, 2); // par 71, 15 bogeys
  // backup, wipe, restore
  await tap('tab', 'setup'); await shot('14-setup', 1); await p.evaluate(() => { navigator.canShare = () => false; }); const dl = p.waitForEvent('download'); await tap('backup'); const f = `${out}/backup.json`; await (await dl).saveAs(f);
  const B = JSON.parse(fs.readFileSync(f)); const r0 = B.rounds[0]; for (const [i, off] of [[1, 3], [2, 1], [3, 2]].values()) B.rounds.push({ ...structuredClone(r0), id: 'x' + i, date: `2026-12-${10 + i}`, holes: r0.holes.map((h, k) => k % 4 < off - 1 ? { ...h, score: h.score + 1, pen: { drop: 1, ob: 0, other: 0 } } : h) }); fs.writeFileSync(f, JSON.stringify(B));
  await p.evaluate(() => localStorage.clear()); await p.reload(); await tap('begin'); await tap('tab', 'stats'); const fc = p.waitForEvent('filechooser'); await tap('load'); await (await fc).setFiles(f); await p.getByText('4 rounds added').waitFor(); await p.waitForTimeout(3300); await shot('15-stats', 1); await tap('tab', 'range'); await shot('16-range', 1); await tap('tab', 'home'); await shot('17-home', 1);
  const broken = structuredClone(B); broken.rounds[0].id = 'z'; broken.rounds[0].cardTotal = 99; fs.writeFileSync(f, JSON.stringify(broken)); await tap('tab', 'setup'); const fc2 = p.waitForEvent('filechooser'); await tap('load'); await (await fc2).setFiles(f); await p.getByText('its card says 99').waitFor(); assert.equal(await p.evaluate(() => JSON.parse(localStorage['break90.v1']).rounds.length), 4);
  await p.selectOption('[data-ch=theme]', 'night'); await tap('tab', 'home'); await shot('18-evening'); await tap('tab', 'setup'); await p.locator('[data-act=cardedit]').first().click(); await shot('19-cardedit');
  // offline restart
  await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500); await cx.setOffline(true); await p.reload(); await p.getByText('Break 90').first().waitFor(); console.log('offline restart ok');
  console.log('errors:', errs); assert.deepEqual(errs, []); await b.close(); srv.close(); console.log('E2E PASS');
})().catch(e => { console.error('E2E FAIL', e.message.slice(0, 1500)); process.exit(1); });
