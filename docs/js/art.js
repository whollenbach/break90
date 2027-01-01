// Original artwork, drawn in code. The mascot is a hadeda ibis in an argyle vest.
const INK = '#1c3b2b', L = `stroke="${INK}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"`;
export const hadeda = `<g fill="none" ${L}>
<path d="M40 78 38 98l-4 10M54 78l4 18-1 12" stroke="#b8503a" stroke-width="4"/>
<path d="M26 110h16q3 0 2-4-7-1-9-5-4 3-8 3-3 2-1 6ZM49 110h17q3 0 2-4-7-1-10-5-4 3-7 3-4 2-2 6Z" fill="#fffaf0"/>
<path d="M22 44 8 12M17 42 2 20M26 40 20 8" stroke="#8b9a90"/><path d="M4 9l8 2-2 6-7-2ZM-2 18l7-1 1 6-7 1ZM16 5l8 0 0 6-8 0Z" fill="#dfe6dc"/>
<path d="M13 38 30 32 42 72 27 78Z" fill="#b8402f"/><path d="M15 46 33 40" stroke="#f2c14e"/>
<path d="M14 66Q2 74-6 88 12 88 30 80Z" fill="#6f8377"/>
<path d="M18 62Q26 36 52 38 74 42 72 62 68 84 42 84 20 82 18 62Z" fill="#8fa396"/>
<path d="M31 43Q42 36 54 38 73 42 72 62 68 82 46 84 26 66 31 43Z" fill="#f2c14e"/>
<path d="M44 46 53 58 44 70 35 58ZM62 46 71 58 62 70 53 58Z" fill="#e79a92" stroke-width="2"/><path d="M35 46 62 74M62 42 42 74" stroke="#fffaf0" stroke-width="1.5" stroke-dasharray="3 4"/>
<path d="M56 42Q60 30 60 20 62 8 74 9 86 12 83 24 78 30 74 32 74 42 70 52 62 52 56 42Z" fill="#8fa396"/>
<path d="M55 40Q62 47 73 43" stroke="#fffaf0" stroke-width="5"/>
<path d="M82 17Q104 20 110 44 100 29 80 27Z" fill="#b8402f"/>
<circle cx="75" cy="18" r="3.4" fill="#fffaf0" stroke-width="2"/><circle cx="76" cy="18" r="1" fill="${INK}"/>
<path d="M58 14Q58-2 74-1 86 1 86 10 92 11 97 14 84 15 78 12 68 11 58 14Z" fill="#1f5137"/><path d="M73-2v-2" stroke-width="5"/></g>`;
const tree = (x, y, s, c) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M0 0V-22" fill="none" ${L}/><path d="M-17-20Q-26-34-12-41-10-57 4-54 20-54 17-39 27-28 14-19Z" fill="${c}" ${L}/></g>`;
/** The mascot walks toward the flag as your best score closes in on the goal. */
export function scene(el, best, goal, day) {
  const t = best ? Math.max(0, Math.min(1, (goal + 21 - best) / 21)) : 0, x = 26 + t * 196, sky = day ? '#b9dbe3' : '#1b4a4a', hill = day ? '#7fb08a' : '#2b6a50', far = day ? '#a5cba6' : '#235a49';
  el.innerHTML = `<svg viewBox="0 0 390 230" preserveAspectRatio="xMidYMax slice"><rect width="390" height="230" fill="${sky}"/>
  <circle cx="312" cy="52" r="25" fill="${day ? '#f2c14e' : '#f6eeda'}" ${L}/>${day ? '' : '<circle cx="304" cy="46" r="4" fill="#dccfae"/><circle cx="319" cy="58" r="6" fill="#dccfae"/>'}
  <path d="M36 62q4-16 20-12 8-16 24-6 18-4 18 12 12 2 8 12H32q-6-4 4-6Z" fill="#fffaf0" ${L}/><path d="M176 38q3-10 14-8 8-9 18-1 12-1 11 9H174Z" fill="#fffaf0" ${L}/>
  <path d="M-5 138Q60 92 130 128T270 118 400 126V235H-5Z" fill="${far}" ${L}/>${tree(36, 142, .8, '#2f6b48')}${tree(350, 140, .95, '#2f6b48')}${tree(252, 138, .7, '#3b7d55')}
  <path d="M-5 164Q90 138 200 154T400 146V235H-5Z" fill="${hill}" ${L}/><path d="M-5 190Q120 162 230 180 300 190 400 168V235H-5Z" fill="#4f9160" ${L}/>
  <path d="M262 190Q300 168 352 178 384 188 350 202 300 214 270 204 252 198 262 190Z" fill="#a8cf82" ${L}/><path d="M238 214q14-12 32-5 20 2 10 13-20 8-36 3-14-3-6-11Z" fill="#f3dfb0" ${L}/>
  <ellipse cx="322" cy="192" rx="6" ry="2.4" fill="${INK}"/><path d="M322 192V112" fill="none" ${L}/><path d="M323 113q16-7 28 2 10 5 16-1-4 12 1 22-12 4-22-2-12-5-22 2Z" fill="#e79a92" ${L}/><text x="345" y="131" text-anchor="middle" font-family="Display" font-size="14" fill="${INK}">${goal}</text>
  <g transform="translate(${x.toFixed(0)} 100)">${hadeda}</g></svg>`;
}
const P = { nine: ['44', '#e79a92'], pen: ['1', '#a9cfe0'], dbl: ['3', '#f2c14e'], putt: ['0', '#a8cf82'], run: ['×3', '#f3dfb0'], goal: [null, '#b8402f', '#fffaf0'] };
/** Stitched patch for a trophy. */
export function patch(id, won, goal) {
  const [t, c, ink = INK] = P[id];
  return `<svg class="patch" viewBox="0 0 64 64" aria-hidden="true">${won ? `<circle cx="32" cy="32" r="30" fill="${c}" stroke="${INK}" stroke-width="3"/><circle cx="32" cy="32" r="24.5" fill="none" stroke="${ink}" stroke-width="2" stroke-dasharray="4 3.7"/><text x="32" y="40" text-anchor="middle" font-family="Display" font-size="23" fill="${ink}">${t ?? goal}</text>` : `<circle cx="32" cy="32" r="29" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="5 4.1"/><text x="32" y="40" text-anchor="middle" font-family="Display" font-size="23" fill="currentColor">${t ?? goal}</text>`}</svg>`;
}
const I = { home: 'M4 11 12 4l8 7v9h-5v-6H9v6H4Z', play: 'M8 21V3q5-1 11 4-6 4-11 4M4 21h9', stats: 'M5 20v-6M12 20V9M19 20V4', range: 'M12 3a9 9 0 1 0 .1 0M12 8a4 4 0 1 0 .1 0', setup: 'M4 7h9M19 7h1M16 4.5v5M4 17h1M11 17h9M8 14.5v5' };
export const icon = k => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${I[k]}"/></svg>`;
