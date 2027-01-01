// Regenerates the README artwork: node assets/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert';

const SANS = `font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif"`;
const MONO = `font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace"`;

const svg = (w, h, label, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" role="img" aria-label="${label}">
<style>.still{display:none}@media(prefers-reduced-motion:reduce){.move{display:none}.still{display:inline}}</style>
<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="24" fill="#09090b" stroke="#27272a" stroke-width="2"/>
${body}
</svg>
`;
const motionSafe = (move, still) => `<g class="move">${move}</g><g class="still">${still}</g>`;

// ---------- hero: extruded letters, ray-sampled into ASCII with a depth buffer ----------
const LETTERS = [
  { w: 110, loops: [[[0,140],[36,0],[74,0],[110,140],[81,140],[74,110],[36,110],[29,140]], [[43,84],[67,84],[55,34]]] },
  { w: 124, loops: [[[0,140],[0,0],[34,0],[62,62],[90,0],[124,0],[124,140],[96,140],[96,56],[70,112],[54,112],[28,56],[28,140]]] },
  { w: 30, loops: [[[0,140],[0,0],[30,0],[30,140]]] },
  { w: 104, loops: [[[0,140],[0,0],[72,0],[100,26],[100,64],[78,86],[104,140],[72,140],[50,92],[28,92],[28,140]], [[28,26],[62,26],[72,36],[72,58],[62,68],[28,68]]] },
];
const SCALE = 1.6, GAP = 30, DEPTH = 84, FOCAL = 1100, FRAMES = 48, SECONDS = 6;
const CW = 7, CH = 11, COLS = 114, ROWS = 26, X0 = 48, Y0 = 62;
const TIERS = ['#15803d', '#4ade80', '#ffffff']; // sides, faces, highlight

const inside = (x, y, loops) => loops.reduce((hit, l) => l.reduce((h, [x1, y1], i) => {
  const [x2, y2] = l[(i + 1) % l.length];
  return (y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !h : h;
}, hit), false);

// Surface points per letter: [x, y, z, edgeNormal], edgeNormal null on the front face.
let left = 82;
const surfaces = LETTERS.map(({ w, loops }) => {
  const pts = [], put = (x, y, z, n) => pts.push([(x - w / 2) * SCALE, (y - 70) * SCALE, z, n]);
  for (let x = 0.5; x < w; x += 1.5) for (let y = 0.5; y < 140; y += 1.5) if (inside(x, y, loops)) put(x, y, -DEPTH / 2, null);
  for (const l of loops) l.forEach(([x1, y1], i) => {
    const [x2, y2] = l[(i + 1) % l.length], len = Math.hypot(x2 - x1, y2 - y1);
    for (let d = 0; d <= len; d += 1.5) for (let z = -DEPTH / 2 + 2; z <= DEPTH / 2; z += 3)
      put(x1 + ((x2 - x1) * d) / len, y1 + ((y2 - y1) * d) / len, z, (y2 - y1) / len);
  });
  const cx = left + (w * SCALE) / 2;
  left += (w + GAP) * SCALE;
  return { pts, cx };
});

function render(t) {
  const depth = new Float64Array(COLS * ROWS).fill(Infinity), cells = Array(COLS * ROWS).fill(null);
  surfaces.forEach(({ pts, cx }, i) => {
    const a = 2 * Math.PI * t - i * 0.55 + 0.9, yaw = 0.55 * Math.sin(a), pitch = 0.24 * Math.cos(a);
    const [sy, cy, sp, cp] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
    for (const [x, y, z, n] of pts) {
      const x1 = x * cy + z * sy, z1 = z * cy - x * sy, y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp;
      const s = FOCAL / (FOCAL + z2), px = cx + x1 * s, py = 205 + y2 * s;
      const c = Math.floor((px - X0) / CW), r = Math.floor((py - Y0) / CH), k = r * COLS + c;
      if (c < 0 || r < 0 || c >= COLS || r >= ROWS || z2 >= depth[k]) continue;
      depth[k] = z2;
      if (n === null) {
        // A diagonal glint crosses the whole word once per loop.
        const glint = Math.abs(px + y * 0.6 - (-250 + 1450 * t));
        cells[k] = glint < 38 ? [2, '@'] : [1, glint < 75 ? '%' : '#'];
      } else cells[k] = [0, ':-=+*'[Math.min(4, Math.floor(Math.abs(n) * 2.5 + (1 - (z + DEPTH / 2) / DEPTH) * 2.4))]];
    }
  });
  return TIERS.map((color, tier) => {
    let rows = '';
    for (let r = 0; r < ROWS; r++) {
      const line = cells.slice(r * COLS, (r + 1) * COLS).map(c => (c?.[0] === tier ? c[1] : ' ')).join('').trimEnd();
      const text = line.trimStart(), start = line.length - text.length;
      // textLength pins the grid, whatever monospace font the viewer has.
      if (text) rows += `<text x="${X0 + start * CW}" y="${Y0 + r * CH + 9}" textLength="${text.length * CW}">${text.replaceAll(' ', '\u00a0')}</text>`; // browsers collapse plain spaces
    }
    return rows && `<g fill="${color}">${rows}</g>`;
  }).join('');
}
const frames = Array.from({ length: FRAMES }, (_, f) => render(f / FRAMES));
assert.ok(frames.every(f => f.includes('#') && f.includes(':')), 'every frame must draw faces and sides');
const key = n => +(n / FRAMES).toFixed(5);
const reel = frames.map((f, i) => {
  const timing = i === 0 ? `values="visible;hidden" keyTimes="0;${key(1)}"` : `values="hidden;visible;hidden" keyTimes="0;${key(i)};${key(i + 1)}"`;
  return `<g visibility="hidden">${f}<animate attributeName="visibility" calcMode="discrete" dur="${SECONDS}s" repeatCount="indefinite" ${i === FRAMES - 1 ? `values="hidden;visible" keyTimes="0;${key(i)}"` : timing}/></g>`;
}).join('\n');

const facts = [['2017', 'writing code since'], ['31', 'countries with clients'], ['4.8/5', 'from 128 reviews']];
const cursor = extra => `<rect x="568" y="368" width="14" height="28" fill="#22c55e">${extra}</rect>`;
writeFileSync(new URL('hero.svg', import.meta.url), svg(1200, 430, 'Amir. Building things that matter.', `
<text x="48" y="44" ${MONO} font-size="20" fill="#a1a1aa"><tspan fill="#22c55e">amir@algeria</tspan>:~$ ./whoami --3d</text>
<g ${MONO} font-size="12" font-weight="700">${motionSafe(reel, frames[40])}</g>
<text x="48" y="391" ${MONO} font-size="28" fill="#fafafa" textLength="508"><tspan fill="#22c55e">&gt;</tspan> Building things that matter.</text>
${motionSafe(cursor('<animate attributeName="opacity" calcMode="discrete" dur="1.1s" repeatCount="indefinite" values="1;0"/>'), cursor(''))}
<path d="M876 72V374" stroke="#27272a" stroke-width="2"/>
${facts.map(([n, l], i) => `<text x="912" y="${120 + i * 106}" ${MONO} font-size="46" font-weight="700" fill="#fafafa">${n}</text><text x="912" y="${150 + i * 106}" ${MONO} font-size="19" fill="#a1a1aa">${l}</text>`).join('\n')}`));

// ---------- project cards ----------
const card = (name, role, lines, accent, logo) => svg(600, 300, `${name}. ${role}. ${lines.join(' ')}`, `
<text x="36" y="74" ${SANS} font-size="44" font-weight="700" fill="#fafafa">${name}</text>
<text x="36" y="108" ${SANS} font-size="22" fill="${accent}">${role}</text>
${lines.map((l, i) => `<text x="36" y="${232 + i * 30}" ${SANS} font-size="22" fill="#d4d4d8">${l}</text>`).join('\n')}
<g transform="translate(416 36) scale(.28906)">${logo}</g>`);

// Bytio's mark is a block cursor, so it blinks like one.
const block = extra => `<rect x="160" y="112" width="192" height="288" rx="24" fill="#C5F24A">${extra}</rect>`;
writeFileSync(new URL('bytio.svg', import.meta.url), card('Bytio', 'CTO', ['Senior software studio for web apps,', 'MVPs and internal tools.'], '#C5F24A',
  `<rect width="512" height="512" rx="96" fill="#070709" stroke="#3f3f46" stroke-width="6"/>
${motionSafe(block('<animate attributeName="opacity" dur="2.4s" repeatCount="indefinite" values="1;1;.12;.12;1" keyTimes="0;.6;.66;.9;1"/>'), block(''))}`));

// Boxly's lid drops shut, then pops back to the logo pose.
const lid = extra => `<path d="M120.5 169.5L376.5 135.5L388 200L132 233Z">${extra}</path>`;
writeFileSync(new URL('boxly.svg', import.meta.url), card('Boxly', 'Founder', ['Everything you’re into, on one link:', 'films, games, albums and socials.'], '#FF6A47',
  `<rect width="512" height="512" rx="124" fill="#FF6A47"/>
<g fill="none" stroke="#fff" stroke-width="31" stroke-linejoin="round"><rect x="138.5" y="230" width="235" height="143.5"/>
${motionSafe(lid('<animateTransform attributeName="transform" type="rotate" dur="4s" repeatCount="indefinite" values="0 132 233;0 132 233;7.4 132 233;7.4 132 233;-9 132 233;0 132 233;0 132 233" keyTimes="0;.5;.58;.66;.74;.82;1"/>'), lid(''))}</g>`));

// ---------- toolbox cards ----------
// Brand marks come from Simple Icons (CC0); tools without one get a line glyph on the same 24px grid.
const BRANDS = JSON.parse(readFileSync(new URL('icons.json', import.meta.url), 'utf8'));
const brand = (name, color) => `<path fill="${color}" d="${BRANDS[name]}"/>`;
const line = (color, d) => `<path fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;
const TOOLBOX = {
  ai: ['AI and agents', [
    ['Claude', brand('claude', '#D97757')],
    ['Claude Code', brand('claudecode', '#D97757')],
    ['Antigravity', line('#60a5fa', 'M3 20C7 20 8 4 12 4S17 20 21 20M8.5 15C10 11.500 14 11.500 15.500 15')],
    ['Custom skills', line('#facc15', 'M12 2.500L14.300 9.700L21.500 12L14.300 14.300L12 21.500L9.700 14.300L2.500 12L9.700 9.700Z')],
    ['Context', line('#a78bfa', 'M12 3L21 7.500L12 12L3 7.500ZM3 12L12 16.500L21 12M3 16.500L12 21L21 16.500')],
    ['Orchestration', line('#4ade80', 'M12 8V12M5 16V12H19V16M9.500 3H14.500V8H9.500ZM2.500 16H7.500V21H2.500ZM16.500 16H21.500V21H16.500Z')],
  ]],
  libraries: ['Libraries', [
    ['Vike', line('#facc15', 'M13.500 2L5 13.500H11L10 22L19 10H12.500Z')],
    ['Vue i18n', brand('vuedotjs', '#42B883')],
    ['Chart.js', brand('chartdotjs', '#FF6384')],
    ['Mongoose', brand('mongoose', '#F04D35')],
    ['Quick.db', line('#38bdf8', 'M4 6C4 1.800 20 1.800 20 6S4 10.200 4 6V18C4 22.200 20 22.200 20 18V6M4 12C4 16.200 20 16.200 20 12')],
    ['REST APIs', line('#2dd4bf', 'M7 7L2 12L7 17M17 7L22 12L17 17M14 4L10 20')],
  ]],
  media: ['Media', [
    ['FFmpeg', brand('ffmpeg', '#4CAF50')],
    ['MoviePy', line('#fb923c', 'M3 4H21V20H3ZM7.500 4V20M16.500 4V20M3 9.300H7.500M3 14.700H7.500M16.500 9.300H21M16.500 14.700H21')],
    ['WhisperX', line('#4ade80', 'M3 10V14M7.500 6V18M12 2.500V21.500M16.500 7V17M21 10V14')],
  ]],
  graphics: ['Graphics', [
    ['WebGL', brand('webgl', '#f87171')],
    ['Animation', line('#f472b6', 'M3 20C15 20 9 4 21 4M3 20H12M21 4H12M12 20H12.010M12 4H12.010')],
    ['Creative code', line('#a78bfa', 'M8 3C4 3 7 11 3 12C7 13 4 21 8 21M16 3C20 3 17 11 21 12C17 13 20 21 16 21M12 9V15M9 12H15')],
  ]],
};
for (const [file, [title, tools]] of Object.entries(TOOLBOX)) {
  const tiles = tools.map(([name, icon], i) => {
    const x = 110 + (i % 3) * 190, y = 88 + Math.floor(i / 3) * 156;
    return `<rect x="${x - 46}" y="${y}" width="92" height="92" rx="22" fill="#18181b" stroke="#27272a" stroke-width="2"/>
<g transform="translate(${x - 24} ${y + 22}) scale(2)">${icon}</g>
<text x="${x}" y="${y + 122}" text-anchor="middle" ${SANS} font-size="21" fill="#d4d4d8">${name}</text>`;
  }).join('\n');
  writeFileSync(new URL(`${file}.svg`, import.meta.url), svg(600, 88 + Math.ceil(tools.length / 3) * 156, `${title}: ${tools.map(t => t[0]).join(', ')}`, `
<text x="36" y="56" ${SANS} font-size="28" font-weight="700" fill="#fafafa">${title}</text>
${tiles}`));
}
