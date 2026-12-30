"use strict";
// "Bugun" ekrani: olti vaqt zigzag yo'ldagi oltita bekat. Ikki ko'rinish bor (LOOKS):
// tilla yo'lda har vaqtning o'z binosi, yoki ko'k yo'lda silliq doiralar.
// Rasm faqat bir marta chiziladi; har soniyada faqat yo'lning oltin qismi va shar siljiydi.
// Hududga xos matnlar bu yerga HTML bo'lib kirmaydi: ular el() orqali yoziladi (app.js).

const STEPS = [92, 104, 105, 108, 112, 115]; // kirish yo'li va bekatlar orasi
const SIZES = [0.82, 0.86, 0.9, 0.97, 1.02, 0.98];
const HEIGHT = 676; // masshtab 1 bo'lgandagi balandlik
// Shar bekat ustini yopmasin: oraliqning ko'rinib turgan qismi (birinchisi - tepadan kirish yo'li).
const VISIBLE = [[0.3, 0.76], [0.2, 0.78], [0.2, 0.78], [0.2, 0.78], [0.2, 0.78], [0.2, 0.78]];

// Keyingi bekat yozuvi uch qatorli: uning ikki yonidagi oraliq kengroq, qolganlari torroq.
function layout(width, room, next) {
  const u = Math.min(1.12, Math.max(0.76, room / HEIGHT));
  const size = Math.min(u, width / 390);
  const wide = STEPS.map((step, i) => step * (i === next ? 1.2 : i === next + 1 ? 1.34 : 1));
  const fit = 544 / wide.slice(1).reduce((sum, step) => sum + step, 0);
  const ys = [86 * u];
  for (const step of wide.slice(1)) ys.push(ys[ys.length - 1] + step * fit * u);
  const xs = ys.map((_, i) => width / 2 + (i % 2 ? 1 : -1) * width * (0.272 + 0.009 * i));
  // Bomdoddan oldingi yo'l o'ng chetdan keladi: tungi vaqt shu yerda yuradi.
  return { width, height: ys[5] + 46 * u, u, size, xs: [width + 25, ...xs], ys: [ys[0] - wide[0] * u, ...ys] };
}

// Yo'l nuqtasi: s = 0 kirish, 1..6 bekatlar. k - perspektiva.
function point({ xs, ys, size }, s) {
  const i = Math.min(5, Math.max(0, Math.floor(s)));
  const f = s - i;
  const [a, b, c, d] = [ys[Math.max(0, i - 1)], ys[i], ys[i + 1], ys[Math.min(6, i + 2)]];
  const y = (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f ** 3) / 2;
  const k = (0.62 + (y - ys[1]) / (ys[6] - ys[1]) * 0.62) * size;
  return { x: xs[i] + (xs[i + 1] - xs[i]) * f * f * (3 - 2 * f), y, k };
}

function road(map, from, to, half, drop = 0) {
  const left = [], right = [];
  const count = Math.max(2, Math.ceil((to - from) * 40));
  for (let n = 0; n <= count; n++) {
    const s = from + (to - from) * n / count;
    const { x, y, k } = point(map, s);
    const p = point(map, Math.max(0, s - 0.004)), q = point(map, Math.min(6, s + 0.004));
    const length = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    const dx = -(q.y - p.y) / length * half * k, dy = (q.x - p.x) / length * half * k * 0.6;
    left.push(`${(x + dx).toFixed(1)} ${(y + dy + drop * k).toFixed(1)}`);
    right.unshift(`${(x - dx).toFixed(1)} ${(y - dy + drop * k).toFixed(1)}`);
  }
  return `M${left.concat(right).join("L")}Z`;
}

// Yozuv joyi: bino yonida, kirgan va chiqqan yo'l orasida. Bo'sh joy yetgan eng yaqin
// nuqta olinadi; hech qayerda yetmasa - eng kengi. Natija: binodan masofa va o'rta balandlik.
function labelSpot(map, look, i, start, w, h, ball) {
  const { x } = point(map, i + 1), way = i % 2 ? -1 : 1;
  let best;
  for (let gap = start; !best || gap + w <= map.width * 0.72; gap += 3) {
    let above = -Infinity, below = Infinity;
    for (let n = 0; n <= 100; n++) {
      const s = i + n / 50;
      if (s > 6) break;
      const p = point(map, s), off = (p.x - x) * way;
      if (off < gap - 6 || off > gap + w + 6) continue;
      if (n < 50) above = Math.max(above, p.y + 20 * p.k);
      else below = Math.min(below, p.y - (ball ? 19 : 10 * p.k)); // shar yo'ldan baland turadi
    }
    const { y } = point(map, i + 1);
    above = Math.max(above, y - 60 * map.u);
    below = Math.min(below, y + (i < 5 ? 60 : 22) * map.u);
    // Qarshi tomondagi pastki binoning tepasi va yuqoridagi binoning tagi.
    for (const j of [i - 1, i + 1]) {
      if (j < 0 || j > 5) continue;
      const other = point(map, j + 1), scale = SIZES[j] * map.size;
      if (gap + w < Math.abs(other.x - x) - look.radius(j) * scale) continue;
      if (j > i) below = Math.min(below, other.y - look.tall[j] * scale);
      else above = Math.max(above, other.y + 32 * scale);
    }
    if (!best || below - above > best.space) best = { gap, y: (above + below) / 2, space: below - above };
    if (best.space >= h + 4) break;
  }
  return best;
}

// Hozirgi lahza yo'lda: keyingi bekat va oraliqning o'tgan qismi (0..1).
const place = (index, share) => index + VISIBLE[index][0] + share * (VISIBLE[index][1] - VISIBLE[index][0]);

const rect = (x, y, w, h, fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;

function minaret(x, base, h, w) {
  const top = base - h;
  return rect(x - w / 2, top, w, h, "url(#wall)")
    + rect(x - w * 0.95, base - h * 0.42, w * 1.9, 3, "#f3e6c8")
    + rect(x - w * 0.95, base - h * 0.74, w * 1.9, 3, "#f3e6c8")
    + rect(x - w * 0.8, top - 2, w * 1.6, 3, "#f3e6c8")
    + rect(x - w * 0.3, top - 11, w * 0.6, 10, "url(#wall)")
    + `<path d="M${x - w * 0.42} ${top - 10}Q${x - w * 0.4} ${top - 17} ${x} ${top - 21}Q${x + w * 0.4} ${top - 17} ${x + w * 0.42} ${top - 10}Z" fill="#d9a441"/>`
    + `<path d="M${x} ${top - 20}v-8" stroke="#e0ae4e" stroke-width="1.2"/>`;
}

function dome(x, base, w, fill) {
  return `<path d="M${x - w * 0.46} ${base}C${x - w * 0.62} ${base - w * 0.5} ${x - w * 0.2} ${base - w * 0.82} ${x} ${base - w * 0.95}C${x + w * 0.2} ${base - w * 0.82} ${x + w * 0.62} ${base - w * 0.5} ${x + w * 0.46} ${base}Z" fill="url(#${fill})"/>`
    + `<path d="M${x} ${base - w * 0.93}v${-w * 0.24}" stroke="#e0ae4e" stroke-width="1.5"/><circle cx="${x}" cy="${base - w * 1.06}" r="1.7" fill="#e0ae4e"/>`;
}

const arch = (x, w, h, base = 0) =>
  `<path d="M${x - w / 2} ${base}v${-h * 0.62}q0 ${-h * 0.25} ${w / 2} ${-h * 0.38}q${w / 2} ${h * 0.13} ${w / 2} ${h * 0.38}v${h * 0.62}Z" fill="#ffc766" stroke="#5a3d17"/>`;
const arches = (xs, w, h, base) => xs.map((x) => arch(x, w, h, base)).join("");
const wall = (x, w, h, base = 0) =>
  rect(x - w / 2, base - h, w, h, "url(#wall)") + rect(x - w / 2 - 1.5, base - h - 2, w + 3, 3, "#fff6e0");

function kaaba() {
  const a = [-46, -10], b = [4, 8], c = [44, -12], d = [-6, -28], H = 88;
  const at = (p, h) => `${p[0]} ${p[1] - h}`;
  const face = (p, r, low, high, fill) => `<path d="M${at(p, low)}L${at(r, low)}L${at(r, high)}L${at(p, high)}Z" fill="${fill}"/>`;
  const mid = (p, r, t) => [p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t];
  let g = `<ellipse cx="12" cy="1" rx="56" ry="17" opacity=".5" filter="url(#soft)"/>`
    + face([-49, -10], [4, 11], 0, 6, "#d8cdb6") + face([4, 11], [47, -12], 0, 6, "#a99e88")
    + face(a, b, 5, H, "url(#cloth)") + face(b, c, 5, H, "url(#cloth2)")
    + `<path d="M${at(a, H)}L${at(b, H)}L${at(c, H)}L${at(d, H)}Z" fill="#3a3630" stroke="#6b6253" stroke-width=".8"/>`;
  for (const [low, high, light, dark] of [[58, 69, "url(#gold)", "#b98a35"], [71.5, 73, "#d8a94c", "#96702a"], [54, 55.5, "#d8a94c", "#96702a"]]) {
    g += face(a, b, low, high, light) + face(b, c, low, high, dark);
  }
  for (let i = 1; i < 9; i++) {
    g += face(mid(a, b, i / 9 - 0.028), mid(a, b, i / 9 + 0.028), 61, 66, "#3b2a0c")
      + face(mid(b, c, i / 9 - 0.028), mid(b, c, i / 9 + 0.028), 61, 66, "#33240a");
  }
  return g + face(mid(b, c, 0.2), mid(b, c, 0.46), 17, 46, "#d9a743")
    + face(mid(b, c, 0.23), mid(b, c, 0.43), 19, 44, "#a87a26")
    + face(mid(b, c, 0.325), mid(b, c, 0.335), 19, 44, "#f3d083");
}

function clockTower() {
  let g = "";
  for (const [x, w, h] of [[-30, 15, 44], [30, 15, 44], [-17, 14, 58], [17, 14, 58], [0, 24, 84]]) g += wall(x, w, h);
  for (const x of [-30, -17, 17, 30]) for (const y of [12, 20, 28, 36]) g += rect(x - 4, -y, 8, 3.5, "#ffc766");
  for (const y of [14, 24, 34, 44, 54]) g += rect(-7, -y, 14, 4, "#ffc766");
  return g + `<rect x="-14" y="-89" width="28" height="28" fill="#1d6b48" stroke="#e8c06a" stroke-width="1.5"/>`
    + `<circle cy="-75" r="11" fill="#fffbe9" stroke="#d9a441" stroke-width="1.5"/><path d="M0 -83V-75L6 -72" fill="none" stroke="#1d4a35" stroke-width="1.8"/>`
    + `<path d="M-13 -90L-5 -104H5L13 -90Z" fill="url(#wall)"/><path d="M-4 -104L0 -128L4 -104Z" fill="#d9a441"/>`
    + `<path d="M3 -134a5 5 0 1 1 -6 0a4 4 0 1 0 6 0" fill="#e8b650"/>` + wall(0, 80, 10);
}

// Vaqtlar tartibida: Qubo, Qiblatayn, Payg'ambar masjidi, G'amoma, Ka'ba, Makka soat minorasi.
const BUILDINGS = [
  () => minaret(-24, -10, 52, 4) + minaret(24, -10, 52, 4) + dome(0, -26, 30, "white") + dome(-22, -22, 15, "white")
    + dome(22, -22, 15, "white") + wall(0, 76, 23) + arches([-26, -13, 0, 13, 26], 8, 16) + minaret(-40, 0, 60, 5) + minaret(40, 0, 60, 5),
  () => minaret(-37, 0, 66, 6) + minaret(37, 0, 66, 6) + wall(-14, 24, 8, -22) + wall(14, 24, 8, -22) + dome(-14, -31, 24, "white")
    + dome(14, -31, 24, "white") + wall(0, 66, 23) + arch(0, 15, 20) + arches([-22, 22], 9, 15),
  () => minaret(-26, -8, 62, 4.5) + minaret(26, -8, 62, 4.5) + wall(0, 28, 12, -24) + arches([-8, 0, 8], 4, 9, -24) + dome(0, -37, 32, "green")
    + dome(-27, -24, 15, "grey") + dome(27, -24, 15, "grey") + wall(0, 88, 25) + arches([-36, -24, -12, 0, 12, 24, 36], 8, 18)
    + minaret(-46, 0, 76, 5.5) + minaret(46, 0, 76, 5.5),
  () => minaret(37, -4, 66, 6) + dome(-24, -27, 20, "grey") + dome(20, -27, 20, "grey") + dome(-2, -31, 29, "grey") + wall(0, 72, 27)
    + arches([-27, -14, 14, 27], 9, 18) + arch(0, 13, 22) + dome(-26, -24, 13, "grey") + dome(-9, -26, 12, "grey")
    + dome(9, -26, 12, "grey") + dome(26, -24, 13, "grey"),
  kaaba,
  clockTower,
];

const radial = (id, ...stops) => `<radialGradient id="${id}" cx=".35" cy=".3">${stops.map(([at, color]) => `<stop offset="${at}" stop-color="${color}"/>`).join("")}</radialGradient>`;
const linear = (id, way, ...stops) => `<linearGradient id="${id}" ${way}>${stops.map(([at, color]) => `<stop offset="${at}" stop-color="${color}"/>`).join("")}</linearGradient>`;
const DEFS = "<defs>"
  + radial("white", [0, "#fff"], [0.6, "#eee4d0"], [1, "#a39478"]) + radial("green", [0, "#6fe0a2"], [0.5, "#1f9a5b"], [1, "#0b4a2b"])
  + radial("grey", [0, "#fff"], [1, "#8d8a86"])
  + linear("wall", 'x2="1"', [0, "#fbf1dc"], [1, "#b39f7e"]) + linear("gold", 'x2="1"', [0, "#ffe09a"], [1, "#cf9a3c"])
  + linear("cloth", 'x2="1" y2=".4"', [0, "#2d2a27"], [1, "#121110"]) + linear("cloth2", 'x2="1"', [0, "#0d0c0b"], [1, "#1c1a18"])
  + '<filter id="blur"><feGaussianBlur stdDeviation="8"/></filter><filter id="soft"><feGaussianBlur stdDeviation="5"/></filter>';

function buildingStop(i, next) {
  const r = next ? 58 : 52, e = r * 0.36, kind = next ? "-next" : "";
  let g = "";
  if (i === 4) for (let n = 0; n < 4; n++) g += `<ellipse class="ring" rx="${86 - n * 8}" ry="${32 - n * 3.2}"/>`; // mataf
  return g + `<ellipse class="shade" cx="6" cy="14" rx="${r * 1.12}" ry="${e * 1.2}" filter="url(#soft)"/>`
    + `<path d="M${-r} 0V9A${r} ${e} 0 0 0 ${r} 9V0Z" fill="url(#side${kind})"/><ellipse rx="${r}" ry="${e}" fill="url(#top${kind})" stroke="#e6c273"/>`
    + `<g transform="translate(0 6)">${BUILDINGS[i]()}</g>`;
}

function discStop(i, next, past) {
  const r = DISC.radius(i, next), e = r * 0.52, h = next ? 24 : 15, kind = next ? "-next" : "";
  return `<ellipse class="shade" cx="5" cy="13" rx="${r * 1.3}" ry="${e * 1.3}" filter="url(#soft)"/><g>`
    + `<path d="M${-r} ${-h}V4A${r} ${e} 0 0 0 ${r} 4V${-h}Z" fill="url(#side${kind})"/>`
    + `<ellipse cy="${-h}" rx="${r}" ry="${e}" fill="url(#top${kind})" stroke="${next ? "#eaffff" : "#9aa8b5"}"/>`
    + (past ? `<ellipse cy="${-h}" rx="${r * 0.5}" ry="${e * 0.5}" fill="#38bdd8"/>` : "") + "</g>";
}

// tall - bekat bo'yi, radius - yozuv bekat o'rtasidan shuncha uzoqdan boshlanadi.
const MOSQUES = {
  tall: [90, 97, 107, 98, 113, 142],
  radius: (i, next) => (i === 4 ? 64 : next ? 58 : 56),
  stop: buildingStop,
  side: "#4b453b", edge: "#fff6e2", halo: "#ffc14d", shine: "#fff3d2",
  defs: radial("top", [0, "#fff"], [1, "#b9b1a2"]) + radial("top-next", [0, "#fffbe9"], [1, "#e3a93b"])
    + linear("stone", 'x2="1" y2="1"', [0, "#d9d2c4"], [1, "#8f8779"]) + linear("passed", 'x2="0" y2="1"', [0, "#a87a26"], [1, "#ffd06b"])
    + linear("side", 'x2="1"', [0, "#6b6457"], [0.5, "#e8e1d3"], [1, "#6b6457"])
    + linear("side-next", 'x2="1"', [0, "#6b4a10"], [0.45, "#e9b44c"], [1, "#6b4a10"]),
};
const DISC = {
  tall: [30, 30, 30, 30, 30, 30],
  radius: (i, next) => (20 + 2 * i) * (next ? 1.25 : 1),
  stop: discStop,
  side: "#1a2027", edge: "#8b99a6", halo: "#46d6f2", shine: "#d6fbff",
  defs: radial("top", [0, "#8795a3"], [1, "#36414d"]) + radial("top-next", [0, "#e8fdff"], [1, "#2fb9d6"])
    + linear("stone", 'x2="1" y2="1"', [0, "#566371"], [1, "#2d3641"]) + linear("passed", 'x2="0" y2="1"', [0, "#1b7f95"], [1, "#5fe3fb"])
    + linear("side", 'x2="1"', [0, "#0c1015"], [0.5, "#3a4450"], [1, "#0c1015"])
    + linear("side-next", 'x2="1"', [0, "#07313c"], [0.45, "#2cb5d0"], [1, "#07313c"]),
};
const LOOKS = { mosques: MOSQUES, discs: DISC };

function groundArt(map, look) {
  let g = `${DEFS}${look.defs}</defs>`;
  for (let i = 0; i < 50; i++) {
    g += `<circle class="star" cx="${(i * 97.3) % map.width}" cy="${(i * 41.7) % 190 - 100}" r="${0.4 + i % 3 * 0.3}" opacity="${0.2 + i % 4 * 0.12}"/>`;
  }
  for (let i = 0; i < 15; i++) {
    const y = 10 + map.height * (i / 15) ** 1.4;
    const line = [];
    for (let x = -10; x <= map.width + 14; x += 14) line.push(`${x} ${(y + Math.sin(x / 58 + i * 0.55) * (3 + i * 0.55) + Math.sin(x / 23 + i)).toFixed(1)}`);
    g += `<path class="contour" d="M${line.join("L")}"/>`;
  }
  return g + `<path class="shade" d="${road(map, 0, 6, 19, 26)}" filter="url(#blur)"/>`
    + `<path d="${road(map, 0, 6, 15, 10)}${road(map, 0, 6, 15, 5)}" fill="${look.side}"/>`
    + `<path d="${road(map, 0, 6, 15)}" fill="url(#stone)" stroke="${look.edge}" stroke-opacity=".6" stroke-width=".8"/>`;
}

function stopArt(map, look, i, next, past) {
  const { x, y } = point(map, i + 1);
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(SIZES[i] * map.size).toFixed(3)})">${look.stop(i, next, past)}</g>`;
}

const passedArt = (map, look, to, from = 0) => `<path d="${road(map, from, to, 13)}" fill="${look.halo}" opacity=".35"/>`
  + `<path d="${road(map, from, to, 9)}" fill="url(#passed)"/><path d="${road(map, from, to, 2)}" fill="${look.shine}" opacity=".6"/>`;
