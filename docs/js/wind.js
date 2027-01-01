// Current wind from Open-Meteo. Only the course's position is sent, never yours.
const KEEP = 20 * 60e3; const got = new Map();
export async function wind(id, p) {
  const w = got.get(id); if (w && Date.now() - w.t < KEEP) return w.v;
  got.set(id, { t: Date.now() - KEEP + 60e3, v: w?.v ?? null });
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${p.lat.toFixed(2)}&longitude=${p.lon.toFixed(2)}&current=wind_speed_10m,wind_direction_10m,wind_gusts_10m`, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error('No wind report'); const c = (await r.json()).current, v = { kmh: c.wind_speed_10m, from: c.wind_direction_10m, gust: c.wind_gusts_10m };
  if (![v.kmh, v.from].every(Number.isFinite)) throw new Error('No wind report'); got.set(id, { t: Date.now(), v }); return v;
}
/** Rule of thumb: 1% longer per mph into you, half a percent shorter per mph behind. `aim` is a bearing in radians. */
export function plays(m, aim, w) {
  const a = w.from * Math.PI / 180 - aim, head = w.kmh / 1.609 * Math.cos(a), side = w.kmh * Math.sin(a);
  return { m: m * (1 + (head > 0 ? .01 : .005) * head), word: w.kmh < 5 ? 'light' : Math.abs(Math.cos(a)) < .4 ? `from the ${side > 0 ? 'right' : 'left'}` : head > 0 ? 'into you' : 'behind you' };
}
