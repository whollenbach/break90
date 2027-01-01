// Clubhouse scene, drawn in code at low resolution.
const GOLFER = ['...hh...', '..hhhh..', '...ss...', '..rrrr..', '.srrrrs.', '..rrrrs.', '..rrrr.c', '..nnnn.c', '..n..n.c', '..n..n.c', '.ww..wwc'];
const K = { h: '#f6efd6', s: '#d79a6b', r: '#e4433a', n: '#22304a', w: '#f6efd6', c: '#b9c4c9' };
const TREE = ['...g...', '..ggg..', '.ggGgg.', '.gGggg.', 'gggggGg', 'ggGgggg', '.ggggg.', '...b...', '...b...'];
const TK = { g: '#1f6b3a', G: '#2f8a4c', b: '#6b4a2b' };
const sprite = (g, rows, k, x, y) => rows.forEach((r, j) => [...r].forEach((c, i) => { if (k[c]) { g.fillStyle = k[c]; g.fillRect(x + i, y + j, 1, 1); } }));
/** The golfer walks toward the flag as your best score closes in on the goal. */
export function scene(cv, best, goal, day) {
  const g = cv.getContext('2d'), W = cv.width = 180, H = cv.height = 92;
  const sky = day ? ['#8fd0f2', '#a9dcf4', '#c8e9f3', '#e4f3ec'] : ['#0b1830', '#122445', '#1b3458', '#27486a'];
  sky.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, i * 14, W, 20); });
  if (day) { g.fillStyle = '#ffd84d'; g.fillRect(142, 9, 12, 12); g.fillRect(140, 11, 16, 8); } else { g.fillStyle = '#f6efd6'; for (let i = 0; i < 26; i++) g.fillRect(i * 47 % W, i * 29 % 40, 1, 1); g.fillRect(143, 9, 10, 12); g.fillRect(142, 11, 12, 8); g.fillStyle = sky[0]; g.fillRect(140, 8, 7, 9); }
  g.fillStyle = day ? '#5fae8a' : '#1a4a4a'; for (let x = 0; x < W; x++) { const h = Math.max(4, Math.round(12 + 7 * Math.sin(x / 17) + 4 * Math.sin(x / 7))); g.fillRect(x, 62 - h, 1, h); }
  g.fillStyle = '#2f7d3b'; g.fillRect(0, 60, W, 32); g.fillStyle = '#4b9a45'; g.fillRect(0, 70, W, 14); g.fillStyle = '#56a84d'; for (let x = 0; x < W; x += 20) g.fillRect(x, 70, 10, 14);
  g.fillStyle = '#ecd08f'; g.fillRect(112, 80, 18, 4); g.fillRect(115, 79, 12, 6); g.fillStyle = '#3b7dd8'; g.fillRect(64, 84, 30, 5); g.fillStyle = '#6aa5ec'; g.fillRect(70, 86, 6, 1); g.fillRect(82, 87, 7, 1);
  [[2, 51], [17, 54], [88, 53], [124, 52], [170, 54]].forEach(([x, y]) => sprite(g, TREE, TK, x, y));
  g.fillStyle = '#8ccf5a'; g.fillRect(140, 72, 34, 8); g.fillRect(144, 71, 26, 10); g.fillStyle = '#0c1a13'; g.fillRect(158, 77, 3, 1);
  g.fillStyle = '#f6efd6'; g.fillRect(159, 50, 1, 28); g.fillStyle = '#e4433a'; g.fillRect(160, 50, 10, 3); g.fillRect(160, 53, 7, 2); g.fillRect(160, 55, 4, 2);
  const t = best ? Math.max(0, Math.min(1, (goal + 21 - best) / 21)) : 0, x = Math.round(8 + t * 134);
  g.fillStyle = 'rgba(12,26,19,.35)'; g.fillRect(x, 82, 10, 1); sprite(g, GOLFER, K, x, 71); g.fillStyle = '#fff'; g.fillRect(x + 11, 81, 1, 1);
}
