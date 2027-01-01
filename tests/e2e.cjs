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
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/favicon/.test(m.text()) && errs.push(m.text()));
  const way = (id, tags, pts) => ({ type: 'way', id, tags, geometry: pts }), box = (x, y, rx, ry) => Array.from({ length: 12 }, (_, i) => at(x + rx * Math.cos(i * Math.PI / 6), y + ry * Math.sin(i * Math.PI / 6)));
  const els = [way(1, { leisure: 'golf_course', name: 'Umhlali Country Club' }, box(400, 0, 4000, 4000))];
  for (let i = 0; i < 17; i++) { const x = i * 120, L = [300, 396, 378, 181, 490, 139, 326, 371, 342, 489, 172, 368, 435, 280, 385, 324, 385][i]; els.push(way(10 + i, { golf: 'hole', ref: '' + (i + 1), par: '4' }, [at(x, 0), at(x + 12, L * .6), at(x, L)]), way(100 + i, { golf: 'green' }, box(x, L, 13, 16)), way(200 + i, { golf: 'bunker' }, box(x + 22, L - 14, 7, 5)), way(300 + i, { golf: 'fairway' }, box(x + 6, L * .6, 18, L * .25))); }
  els.push(way(400, { natural: 'water' }, box(-30, 190, 16, 22)));
  await cx.route(/overpass/, r => { const q = decodeURIComponent(r.request().postData() || ''); r.fulfill({ json: { elements: /out\+?\s?tags|out tags/.test(q) ? [{ type: 'way', id: 1, tags: els[0].tags, center: O, bounds: { minlat: -29.54, maxlat: -29.46, minlon: 31.16, maxlon: 31.25 } }] : els }, headers: { 'access-control-allow-origin': '*' } }); });
  const tap = (a, v) => p.locator(`[data-act="${a}"]${v == null ? '' : `[data-v="${v}"]`}:visible`).first().click();
  const put = (k, v) => p.locator(`[data-act=put][data-k=${k}][data-v="${v}"]`).click();
  const wide = async n => { const o = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert.ok(o <= 0, `${n} overflows by ${o}`); const small = await p.evaluate(() => [...document.querySelectorAll('button')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 40 && !b.classList.contains('link')).map(b => b.textContent)); assert.deepEqual(small, [], n); };
  const shot = async (n, full) => { await p.waitForTimeout(250); await wide(n); await p.screenshot({ path: `${out}/${n}.png`, fullPage: !!full }); };
  await p.goto(url); await p.evaluate(() => document.fonts.ready); await shot('01-welcome');
  await p.fill('#w-best', '92'); await tap('begin'); await shot('02-home', 1);
  await tap('tab', 'play'); await shot('03-start'); await tap('edit'); await tap('osm'); await p.locator('[data-act=osmpick]').first().click(); await p.getByText('17 of 18 holes found').waitFor(); await shot('04-found'); await tap('close'); await shot('05-editor');
  // place hole 18 by hand
  await tap('ehole', -1); const c = await p.locator('#map').boundingBox(); for (const y of [.8, .35, .2]) await p.mouse.click(c.x + c.width / 2, c.y + c.height * y); await shot('06-hand');
  assert.ok(await p.evaluate(() => { const g = JSON.parse(localStorage['break90.v1']).courses.umhlali.geo[17]; return g.tee && g.green.f && g.green.b && g.green.c; }));
  await tap('doneedit'); await tap('tab', 'play'); await p.selectOption('#st-tee', { label: await p.locator('#st-tee option').nth(1).textContent() }); await tap('start');
  await p.getByText('from you').waitFor(); await p.waitForTimeout(400); await shot('07-map');
  const d = await p.locator('#dist').innerText(); console.log('hole 1 from tee (true centre 300, front 284, back 316):', d.replace(/\n/g, ' | ')); assert.match(d, /Back 31[567]/); assert.match(d, /\b(299|300|301)m/); assert.match(d, /Front 28[345]/);
  await tap('shot'); await tap('mark', 'Driver'); await cx.setGeolocation({ latitude: at(0, 210).lat, longitude: at(0, 210).lon, accuracy: 5 }); await p.waitForTimeout(700); await tap('shot'); await tap('mark', '9 iron'); await p.getByText('Driver: 210 m').waitFor(); assert.match(await p.locator('#dist').innerText(), /90m/); await shot('08-approach');
  await tap('pane', 'score'); await put('score', 5); await put('putts', 2); await put('tee', 'L'); await put('app', 'S'); await put('around', 1); await put('sand', 0); await tap('pen', 'none'); await shot('09-score', 1);
  await p.reload(); await tap('tab', 'play'); assert.equal(await p.evaluate(() => JSON.parse(localStorage['break90.v1']).live.holes[0].score), 5);
  for (let i = 1; i < 18; i++) { await p.locator('[data-act=hole][data-v="1"]').click(); await tap('pane', 'score'); const par = [4, 4, 4, 3, 5, 3, 4, 4, 4, 5, 3, 4, 5, 4, 4, 4, 4, 3][i], g = i % 5 === 0; await put('score', g ? par : par + 1); await put('putts', 2); if (par > 3) await put('tee', g ? 'hit' : i % 2 ? 'R' : 'L'); await put('app', g ? 'hit' : 'S'); await put('around', g ? 0 : 1); await tap('pen', 'none'); }
  await tap('card'); await shot('10-card'); await tap('close'); await tap('next'); await shot('11-finish'); await tap('savefinal'); await p.waitForTimeout(600); await shot('12-trophy'); await tap('close'); await shot('13-round', 1);
  assert.equal(await p.evaluate(() => JSON.parse(localStorage['break90.v1']).rounds[0].holes.reduce((a, h) => a + h.score, 0)), 86); // par 71, 15 bogeys
  // backup, wipe, restore
  await tap('tab', 'setup'); await shot('14-setup', 1); await p.evaluate(() => { navigator.canShare = () => false; }); const dl = p.waitForEvent('download'); await tap('backup'); const f = `${out}/backup.json`; await (await dl).saveAs(f);
  const B = JSON.parse(fs.readFileSync(f)); const r0 = B.rounds[0]; for (const [i, off] of [[1, 3], [2, 1], [3, 2]].values()) B.rounds.push({ ...structuredClone(r0), id: 'x' + i, date: `2026-12-${10 + i}`, holes: r0.holes.map((h, k) => k % 4 < off - 1 ? { ...h, score: h.score + 1, pen: { drop: 1, ob: 0, other: 0 } } : h) }); fs.writeFileSync(f, JSON.stringify(B));
  await p.evaluate(() => localStorage.clear()); await p.reload(); await tap('begin'); await tap('tab', 'stats'); const fc = p.waitForEvent('filechooser'); await tap('load'); await (await fc).setFiles(f); await p.getByText('4 rounds added').waitFor(); await p.waitForTimeout(3300); await shot('15-stats', 1); await tap('tab', 'range'); await shot('16-range', 1); await tap('tab', 'home'); await shot('17-home', 1);
  const broken = structuredClone(B); broken.rounds[0].id = 'z'; broken.rounds[0].cardTotal = 99; fs.writeFileSync(f, JSON.stringify(broken)); await tap('tab', 'setup'); const fc2 = p.waitForEvent('filechooser'); await tap('load'); await (await fc2).setFiles(f); await p.getByText('its card says 99').waitFor(); assert.equal(await p.evaluate(() => JSON.parse(localStorage['break90.v1']).rounds.length), 4);
  await p.selectOption('[data-ch=theme]', 'day'); await tap('tab', 'home'); await shot('18-day'); await tap('tab', 'setup'); await p.locator('[data-act=cardedit]').first().click(); await shot('19-cardedit');
  // offline restart
  await p.evaluate(() => navigator.serviceWorker.ready); await p.waitForTimeout(500); await cx.setOffline(true); await p.reload(); await p.getByText('Break 90').first().waitFor(); console.log('offline restart ok');
  console.log('errors:', errs); assert.deepEqual(errs, []); await b.close(); srv.close(); console.log('E2E PASS');
})().catch(e => { console.error('E2E FAIL', e.message.slice(0, 1500)); process.exit(1); });
