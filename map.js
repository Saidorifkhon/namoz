"use strict";
// "Bugun" ekrani: olti vaqt zigzag yo'ldagi oltita bekat. Ikki ko'rinish bor (LOOKS):
// tilla yo'lda har vaqtning o'z binosi, yoki ko'k yo'lda silliq doiralar.
// Rasm faqat bir marta chiziladi; har soniyada faqat yo'lning oltin qismi va bola siljiydi.
// Hududga xos matnlar bu yerga HTML bo'lib kirmaydi: ular el() orqali yoziladi (app.js).

const STEPS = [92, 104, 105, 108, 112, 115]; // kirish yo'li va bekatlar orasi
const SIZES = [0.82, 0.86, 0.9, 0.97, 1.02, 0.98];
const HEIGHT = 676; // masshtab 1 bo'lgandagi balandlik
// Bola bekat ustini yopmasin: oraliqning ko'rinib turgan qismi (birinchisi - tepadan kirish yo'li).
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
      else below = Math.min(below, p.y - (ball ? 42 : 10 * p.k)); // bola yo'ldan baland turadi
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

// Binolar bitta fazoda chiziladi: u - old devor bo'ylab o'ngga, v - ichkariga, h - tepaga.
// Yorug'lik chap tepadan: old devor yorug', o'ng yon devor soyada, tomi ko'rinib turadi.
const UX = 0.906, UY = 0.152, VX = 0.423, VY = -0.326, FLAT = 0.36;
const r1 = (n) => +n.toFixed(1);
const at = (u, v, h = 0) => [u * UX + v * VX, u * UY + v * VY - h];
const spot = (...p) => at(...p).map(r1).join(" ");
const shape = (points, fill) => `<path d="M${points.map((p) => spot(...p)).join("L")}Z" fill="${fill}"/>`;
// Devor ustidagi tekis chizma: x - devor bo'ylab, y - manfiy tomonga tepaga.
const front = (u, v, h, art) => `<g transform="matrix(${UX} ${UY} 0 1 ${spot(u, v, h)})">${art}</g>`;
const side = (u, v, h, art) => `<g transform="matrix(${VX} ${VY} 0 1 ${spot(u, v, h)})">${art}</g>`;
const rect = (x, y, w, h, fill) => `<rect x="${r1(x)}" y="${r1(y)}" width="${r1(w)}" height="${r1(h)}" fill="${fill}"/>`;

// Ashyolar: old devor, yon devor, tom, chekka.
const WHITE = ["url(#white-wall)", "url(#white-side)", "#e4d9c3", "#fffaf0"];
const ROSE = ["url(#rose-wall)", "url(#rose-side)", "#d9c6ac", "#fbead2"];
const BASALT = ["url(#basalt)", "url(#basalt-side)", "#cbbb9c", "#e9dabb"];
const TOWER = ["url(#tower)", "url(#tower-side)", "#cdb892", "#f3e2bd"];

const box = (u0, u1, v0, v1, h0, h1, [face, shaded, roof]) =>
  shape([[u0, v0, h0], [u1, v0, h0], [u1, v0, h1], [u0, v0, h1]], face)
  + shape([[u1, v0, h0], [u1, v1, h0], [u1, v1, h1], [u1, v0, h1]], shaded)
  + shape([[u0, v0, h1], [u1, v0, h1], [u1, v1, h1], [u0, v1, h1]], roof);

function teeth(length, step) {
  let d = "M0 .3";
  for (let i = 0; i < Math.round(length / step); i++) d += `v-2.2l${r1(step * 0.3)} -1.1l${r1(step * 0.3)} 1.1v2.2h${r1(step * 0.4)}`;
  return d + "z";
}

// Bino tanasi: devorlar, karniz va tishli parapet.
function hall(u0, u1, v0, v1, h, stuff, step = 4) {
  const edge = stuff[3], w = u1 - u0, d = v1 - v0;
  return box(u0, u1, v0, v1, 0, h, stuff)
    + front(u0, v0, h, rect(-0.6, 0, w + 1.2, 1.6, edge) + rect(0, 1.6, w, 1.3, "rgba(60,40,10,.28)") + `<path d="${teeth(w, step)}" fill="${edge}"/>`)
    + side(u1, v0, h, rect(0, 0, d, 1.6, "#b7a585") + `<path d="${teeth(d, step * 1.6)}" fill="#c4b392"/>`);
}

const archPath = (x, base, w, h) =>
  `M${r1(x - w / 2)} ${r1(base)}v${r1(-h * 0.58)}q0 ${r1(-h * 0.26)} ${r1(w / 2)} ${r1(-h * 0.42)}q${r1(w / 2)} ${r1(h * 0.16)} ${r1(w / 2)} ${r1(h * 0.42)}v${r1(h * 0.58)}z`;
// Ravoq: hoshiya, chuqurlik soyasi, ichkaridan chiqqan yorug'lik.
const arch = (x, w, h, base = 0, trim = "#fffaf0") =>
  `<path d="${archPath(x, base, w, h)}" fill="#4a3114" stroke="${trim}" stroke-width="1.1"/>`
  + `<path d="${archPath(x + w * 0.08, base, w * 0.76, h * 0.88)}" fill="url(#lit)"/>`;
const arches = (xs, ...rest) => xs.map((x) => arch(x, ...rest)).join("");

const drum = (x, y, r, h, fill) =>
  `<path d="M${r1(x - r)} ${r1(y - h)}V${r1(y)}A${r1(r)} ${r1(r * FLAT)} 0 0 0 ${r1(x + r)} ${r1(y)}V${r1(y - h)}Z" fill="${fill}"/>`;
const disc = (x, y, r, fill) => `<ellipse cx="${r1(x)}" cy="${r1(y)}" rx="${r1(r)}" ry="${r1(r * FLAT)}" fill="${fill}"/>`;

function finial(x, y, h) {
  const r = h * 0.2, top = y - h;
  return `<path d="M${r1(x)} ${r1(y + 1)}V${r1(top)}" stroke="#d79f3a" stroke-width="${r1(Math.max(0.9, h * 0.1))}"/>`
    + `<circle cx="${r1(x)}" cy="${r1(y - h * 0.32)}" r="${r1(h * 0.15)}" fill="#f0c463"/>`
    + `<path d="M${r1(x - r)} ${r1(top - r * 1.3)}a${r1(r * 1.15)} ${r1(r * 1.15)} 0 1 0 ${r1(r * 2)} 0a${r1(r * 1.05)} ${r1(r)} 0 0 1 ${r1(-r * 2)} 0z" fill="#f0c463"/>`;
}

// Gumbaz: tomdagi soyasi, derazali baraban, qovurg'alar, yaltiroq joyi.
function dome(u, v, h, w, fill, { base = 0, windows = 0, rise = 1.3, ribs = [-0.8, -0.48, -0.1, 0.3, 0.66], tip = w * 0.3 } = {}) {
  const [x, foot] = at(u, v, h), r = w / 2, y = foot - base, top = y - r * rise;
  let g = `<ellipse cx="${r1(x + r * 0.34)}" cy="${r1(foot)}" rx="${r1(r * 1.16)}" ry="${r1(r * 0.42)}" fill="#2b1d08" opacity=".3"/>`;
  if (base) {
    g += drum(x, foot, r * 0.96, base, "url(#round)");
    for (let i = 0; i < windows; i++) {
      const a = (i + 0.5) / windows * 2 - 1, turn = Math.cos(a * 1.35);
      g += `<path d="${archPath(x + r * 0.94 * Math.sin(a * 1.35), foot + r * 0.34 * turn - base * 0.18, Math.max(0.9, r * 1.5 / windows * turn), base * 0.66)}" fill="#e79c36"/>`;
    }
  }
  g += `<path d="M${r1(x - r)} ${r1(y)}C${r1(x - r * 1.1)} ${r1(y - r * rise * 0.55)} ${r1(x - r * 0.52)} ${r1(y - r * rise * 0.9)} ${r1(x)} ${r1(top)}`
    + `C${r1(x + r * 0.52)} ${r1(y - r * rise * 0.9)} ${r1(x + r * 1.1)} ${r1(y - r * rise * 0.55)} ${r1(x + r)} ${r1(y)}A${r1(r)} ${r1(r * FLAT)} 0 0 1 ${r1(x - r)} ${r1(y)}Z" fill="url(#${fill})"/>`;
  if (ribs.length) {
    g += `<path d="${ribs.map((t) => `M${r1(x)} ${r1(top)}C${r1(x + r * t * 0.55)} ${r1(y - r * rise * 0.88)} ${r1(x + r * t * 1.1)} ${r1(y - r * rise * 0.5)} ${r1(x + r * t)} ${r1(y + r * FLAT * Math.sqrt(1 - t * t))}`).join("")}" fill="none" stroke="#2f2208" stroke-opacity=".24" stroke-width=".7"/>`;
  }
  g += `<ellipse cx="${r1(x - r * 0.38)}" cy="${r1(y - r * rise * 0.5)}" rx="${r1(r * 0.34)}" ry="${r1(r * 0.42)}" fill="url(#gloss)"/>`;
  return g + (tip ? finial(x, top, tip) : "");
}

// Sakkiz qirrali tana: uch qirrasi ko'rinadi.
const shaft = (x, y, r, h, [light, mid, dark]) =>
  rect(x - r, y - h, r * 0.66, h, light) + rect(x - r * 0.36, y - h, r * 0.82, h, mid) + rect(x + r * 0.44, y - h, r * 0.56, h, dark);

const balcony = (x, y, r) =>
  `<path d="M${r1(x - r * 0.58)} ${r1(y + r * 0.95)}L${r1(x - r)} ${r1(y)}H${r1(x + r)}L${r1(x + r * 0.58)} ${r1(y + r * 0.95)}Z" fill="url(#under)"/>`
  + drum(x, y, r, r * 0.42, "url(#round)") + disc(x, y - r * 0.42, r, "#8f7d5d");

const PALE = ["#fffaf0", "#eadfca", "#ab9a7b"], SAND = ["#f8e6c9", "#dcc4a0", "#957f60"];

// Minora: to'rtburchak asos, sharafalar orasida torayib boradigan tana, fonus va uchi.
function minaret(u, v, h, w, { foot = 0, stuff = WHITE, tone = PALE, cap = "cap" } = {}) {
  const [x, ground] = at(u, v), y = ground - foot, r = w / 2, b = w * 0.56;
  const low = h * 0.3, mid = h * 0.57, high = h * 0.77, neck = h * 0.87;
  return box(u - b, u + b, v - b, v + b, foot, foot + low, stuff)
    + front(u - b, v - b, foot + low, rect(-0.5, -0.6, b * 2 + 1, 1.5, stuff[3]) + `<path d="${archPath(b, low * 0.72, b * 0.8, low * 0.42)}" fill="#8b7450" opacity=".75"/>`)
    + shaft(x, y - low + 0.8, r * 0.86, mid - low, tone) + balcony(x, y - mid, r * 1.3)
    + shaft(x, y - mid - r * 0.5, r * 0.68, high - mid - r * 0.5, tone) + balcony(x, y - high, r * 1.06)
    + drum(x, y - high - r * 0.36, r * 0.5, neck - high, "url(#round)")
    + rect(x - r * 0.28, y - neck + r * 0.1, r * 0.2, (neck - high) * 0.6, "#5b4524") + rect(x + r * 0.08, y - neck + r * 0.1, r * 0.2, (neck - high) * 0.6, "#5b4524")
    + `<path d="M${r1(x - r * 0.66)} ${r1(y - neck)}Q${r1(x - r * 0.62)} ${r1(y - h * 0.94)} ${r1(x)} ${r1(y - h)}Q${r1(x + r * 0.62)} ${r1(y - h * 0.94)} ${r1(x + r * 0.66)} ${r1(y - neck)}A${r1(r * 0.66)} ${r1(r * 0.24)} 0 0 1 ${r1(x - r * 0.66)} ${r1(y - neck)}Z" fill="url(#${cap})"/>`
    + finial(x, y - h, w * 0.95);
}

function palm(u, v, h) {
  const [x, y] = at(u, v), top = y - h;
  const leaf = (dx, dy, color) => `<path d="M${r1(x)} ${r1(top)}q${r1(dx * 0.5)} ${r1(dy - 3.6)} ${r1(dx)} ${r1(dy + 1)}q${r1(-dx * 0.45)} ${r1(-1.6)} ${r1(-dx)} ${r1(-dy - 1)}z" fill="${color}"/>`;
  return disc(x + 2, y, 5, "rgba(30,20,5,.3)") + `<path d="M${r1(x - 0.9)} ${r1(y)}L${r1(x - 0.5)} ${r1(top)}h1L${r1(x + 0.9)} ${r1(y)}Z" fill="#7d5c36"/>`
    + leaf(8, 3, "#235c33") + leaf(-8, 3, "#2d7a43") + leaf(9, -1, "#2a6d3c") + leaf(-9, -1, "#48a05c") + leaf(5, -4, "#3c8f50") + leaf(-5, -4, "#5cb56e") + leaf(3, 5, "#235c33") + leaf(-3, 5, "#2d7a43");
}

// Bomdod - Qubo: oppoq, burchaklarida to'rt minora, devor etagi qora toshdan.
function quba() {
  return minaret(-33, 17, 66, 6.6) + minaret(33, 17, 66, 6.6)
    + hall(-36, 36, -17, 17, 24, WHITE)
    + front(-36, -17, 0, rect(0, -6, 72, 6, "url(#plinth)") + arches([12, 21, 51, 60], 5.4, 11, -7.5)
      + rect(27.5, -21.5, 17, 21.5, "#fff8ea") + arch(36, 11, 18))
    + side(36, -17, 0, rect(0, -6, 34, 6, "#4a4239") + arches([10, 18, 26], 6, 11, -7.5, "#cfc0a2"))
    + dome(-19, 7, 24, 15, "white", { tip: 4 }) + dome(21, 7, 24, 15, "white", { tip: 4 })
    + dome(1, 4, 24, 29, "white", { base: 5, windows: 7 })
    + dome(-23, -8, 24, 12, "white", { tip: 3 }) + dome(24, -8, 24, 12, "white", { tip: 3 })
    + minaret(-37, -19, 66, 7.4) + minaret(37, -19, 66, 7.4);
}

// Quyosh - Qiblatayn: ikki gumbaz (kattasi derazali), kirish eshigi yonida ikki minora, palmalar.
function qiblatayn() {
  return hall(-34, 34, -14, 20, 21, WHITE)
    + side(34, -14, 0, arches([9, 17, 25], 5.5, 11, -5, "#cfc0a2"))
    + dome(23, 9, 21, 19, "white", { base: 3 }) + dome(-9, 5, 21, 27, "white", { base: 7, windows: 7 })
    + front(-34, -14, 0, arches([9, 17, 51, 59], 5, 11, -5))
    + minaret(-17, -15, 76, 8.6) + minaret(17, -15, 76, 8.6)
    + box(-11, 11, -20, -13, 0, 25, WHITE) + front(-11, -20, 25, rect(-0.6, -0.6, 23.2, 1.8, "#fffaf0") + arch(11, 12.5, 20, 25))
    + palm(-33, -23, 21) + palm(30, -25, 18);
}

// Peshin - Payg'ambar masjidi: yashil gumbaz, kumush gumbazlar, uzun ravoqli devor, baland minoralar.
function nabawi() {
  const tall = { stuff: ROSE, tone: SAND, cap: "bronze" };
  return minaret(-36, 18, 84, 6.6, tall) + minaret(36, 18, 84, 6.6, tall)
    + hall(-41, 41, -18, 18, 21, ROSE)
    + front(-41, -18, 0, arches([10, 18, 26, 34, 48, 56, 64, 72], 5.6, 13.5) + rect(36.5, -19, 9, 19, "#fbead2") + arch(41, 6.4, 16.5))
    + side(41, -18, 0, arches([8, 16, 24, 32], 6, 13.5, 0, "#c9b08c"))
    + dome(-27, 8, 21, 13, "silver", { base: 2, tip: 3.5 }) + dome(-12, 10, 21, 13, "silver", { base: 2, tip: 3.5 }) + dome(28, 9, 21, 13, "silver", { base: 2, tip: 3.5 })
    + dome(-24, -7, 21, 13, "silver", { base: 2, tip: 3.5 })
    + box(-9, 23, -13, 11, 21, 26, WHITE) + dome(7, -1, 26, 30, "green", { base: 6, windows: 8, rise: 1.42, ribs: [-0.86, -0.64, -0.38, -0.1, 0.18, 0.46, 0.72] })
    + minaret(-42, -20, 84, 7.4, tall) + minaret(42, -20, 84, 7.4, tall);
}

// Asr - G'amoma: qora bazalt devor, och gumbazlar, oldida ravoqli ayvon, bitta minora.
function ghamama() {
  const courses = (w, h) => {
    let d = "";
    for (let y = 3, n = 0; y < h; y += 3.2, n++) {
      d += `M0 ${r1(-y)}h${w}`;
      for (let x = n % 2 ? 3 : 6; x < w; x += 6) d += `M${x} ${r1(-y)}v3.2`;
    }
    return `<path d="${d}" fill="none" stroke="#17130e" stroke-opacity=".4" stroke-width=".5"/>`;
  };
  const cream = { rise: 1.12, tip: 0 };
  return hall(-34, 34, -4, 22, 26, BASALT)
    + dome(-20, 13, 26, 20, "cream", { ...cream, tip: 4 }) + dome(20, 13, 26, 20, "cream", { ...cream, tip: 4 })
    + side(34, -4, 0, courses(26, 25) + arches([8, 18], 7, 14, -5, "#b9a888"))
    + minaret(31, 1, 52, 8.6, { foot: 26, stuff: TOWER, tone: SAND })
    + dome(0, 10, 26, 28, "cream", { base: 4, windows: 6, rise: 1.15 })
    + box(-37, 37, -19, -4, 0, 18, BASALT) + front(-37, -19, 0, courses(74, 17) + arches([8, 22.5, 37, 51.5, 66], 10.4, 14.5, 0, "#a89a82") + rect(-0.6, -19, 75.2, 1.8, "#e9dabb"))
    + side(37, -19, 0, courses(15, 17) + arch(7.5, 9, 13.5, 0, "#8d8069") + rect(0, -19, 15, 1.8, "#b7a585"))
    + [-29, -14.5, 0, 14.5, 29].map((u) => dome(u, -11.5, 18, 13.4, "cream", { ...cream, rise: 0.92 })).join("");
}

// Shom - Ka'ba: Qora tosh burchagi oldinda, o'ngida eshik; tomi oq marmar.
function kaaba() {
  const H = 82, a = [-46, -10], b = [4, 8], c = [44, -12], d = [-6, -30];
  const to = (p, h) => `${r1(p[0])} ${r1(p[1] - h)}`;
  const quad = (p, r, low, high, fill) => `<path d="M${to(p, low)}L${to(r, low)}L${to(r, high)}L${to(p, high)}Z" fill="${fill}"/>`;
  const mid = (p, r, t) => [p[0] + (r[0] - p[0]) * t, p[1] + (r[1] - p[1]) * t];
  const out = ([x, y], k) => [x * k - (k - 1), y * k + (k - 1) * 11];
  const inner = [a, b, c, d].map((p) => mid(p, [-1, -11], 0.09));
  let g = `<g transform="translate(1 8) scale(.91)">` + quad(out(a, 1.09), out(b, 1.09), 0, 6, "#efe6d3") + quad(out(b, 1.09), out(c, 1.09), 0, 6, "#b3a78f")
    + quad(a, b, 5, H, "url(#cloth)") + quad(b, c, 5, H, "url(#cloth2)");
  // Yopinchiq taxlamlari.
  for (let i = 1; i < 12; i++) {
    const t = i / 12 + (i % 3) * 0.012;
    g += quad(mid(a, b, t), mid(a, b, t + 0.03), 5, 55, i % 2 ? "rgba(255,240,205,.09)" : "rgba(0,0,0,.35)")
      + quad(mid(b, c, t), mid(b, c, t + 0.03), 5, 55, i % 2 ? "rgba(255,240,205,.05)" : "rgba(0,0,0,.35)");
  }
  g += `<path d="M${to(a, H)}L${to(b, H)}L${to(c, H)}L${to(d, H)}Z" fill="#26221d"/>`
    + `<path d="M${inner.map((p) => to(p, H)).join("L")}Z" fill="#8f8672"/><path d="M${inner.map((p) => to(p, H - 1.6)).join("L")}Z" fill="url(#marble)"/>`
    + `<path d="M${to(a, H)}L${to(b, H)}L${to(c, H)}" fill="none" stroke="#6f6556" stroke-width=".9"/>`;
  for (const [low, high, light, dark] of [[56, 67, "url(#gold)", "url(#gold-dark)"], [69, 70.4, "#e2b455", "#96702a"], [52.6, 54, "#e2b455", "#96702a"]]) {
    g += quad(a, b, low, high, light) + quad(b, c, low, high, dark);
  }
  const tile = (p, r, t, w, y, h, fill) => {
    const m = mid(p, r, t);
    return `<path d="M${to(mid(p, r, t - w), y)}L${to(m, y - h)}L${to(mid(p, r, t + w), y)}L${to(m, y + h)}Z" fill="${fill}"/>`;
  };
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.5) / 9;
    g += tile(a, b, t, 0.042, 61.5, 4, "#4a3310") + tile(a, b, t, 0.018, 61.5, 1.8, "#ffe9b0")
      + tile(b, c, t, 0.042, 61.5, 4, "#35240a") + tile(b, c, t, 0.018, 61.5, 1.8, "#d9ab4c");
  }
  for (const t of [0.17, 0.5, 0.83]) g += tile(a, b, t, 0.055, 46, 4.6, "#d9a743") + tile(a, b, t, 0.03, 46, 2.5, "#2a1f0c");
  g += tile(b, c, 0.8, 0.055, 46, 4.6, "#a87a26") + tile(b, c, 0.8, 0.03, 46, 2.5, "#1d1509");
  // Eshik va Qora tosh.
  g += quad(mid(b, c, 0.17), mid(b, c, 0.5), 15, 49, "#7d5815") + quad(mid(b, c, 0.195), mid(b, c, 0.475), 16, 47.5, "url(#door)");
  for (const y of [18, 25.5, 33]) g += quad(mid(b, c, 0.22), mid(b, c, 0.32), y, y + 6, "#b07f25") + quad(mid(b, c, 0.35), mid(b, c, 0.45), y, y + 6, "#b07f25");
  g += quad(mid(b, c, 0.22), mid(b, c, 0.45), 41, 45.5, "#8f6419") + quad(mid(b, c, 0.33), mid(b, c, 0.34), 16, 40, "#fff0bd");
  g += `<ellipse cx="4" cy="-10" rx="3.2" ry="4.1" fill="#e9edf0" stroke="#8c949b" stroke-width=".6"/><ellipse cx="4.2" cy="-9.8" rx="1.9" ry="2.7" fill="#17100c"/>`;
  return g + "</g>";
}

// Xufton - Makka soat minorasi: qanot minoralar, oynali devorlar, ikki yuzli soat, hilolli nayza.
function clockTower() {
  const glass = (w, h, cols, lit) => {
    let g = "";
    for (let i = 0; i < cols; i++) {
      const x = (i + 0.5) * w / cols, wide = w / cols * 0.56;
      g += rect(x - wide / 2, -h + 4, wide, h - 5, lit ? "url(#glass)" : "#35555c");
      for (let y = 8, n = i; y < h - 2; y += 5.5, n++) g += n % 3 ? rect(x - wide / 2, -y, wide, 1, lit ? "#e9d7b2" : "#8f7c5c") : rect(x - wide / 2, -y, wide, 3, lit ? "#ffd27a" : "#c98e39");
    }
    return g;
  };
  const block = (u0, u1, v0, v1, h, cols) => box(u0, u1, v0, v1, 0, h, TOWER)
    + front(u0, v0, 0, glass(u1 - u0, h, cols, true)) + side(u1, v0, 0, glass(v1 - v0, h, 2, false))
    + front(u0, v0, h, rect(-0.5, -0.4, u1 - u0 + 1, 1.7, "#fbeccb")) + side(u1, v0, h, rect(0, -0.4, v1 - v0, 1.7, "#b9a479"));
  const dial = (x, y, r, dark) => {
    let ticks = "";
    for (let i = 0; i < 12; i++) {
      const s = Math.sin(i * Math.PI / 6), c = Math.cos(i * Math.PI / 6);
      ticks += `M${r1(x + s * r * 0.72)} ${r1(y + c * r * 0.72)}L${r1(x + s * r * 0.9)} ${r1(y + c * r * 0.9)}`;
    }
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${dark ? "#cfd8c4" : "url(#dial)"}" stroke="${dark ? "#1c5a3e" : "#1f7a50"}" stroke-width="1.7"/>`
      + `<path d="${ticks}" stroke="#1d4a35" stroke-width=".9"/><path d="M${x} ${r1(y - r * 0.68)}V${y}L${r1(x + r * 0.46)} ${r1(y + r * 0.26)}" fill="none" stroke="#123c29" stroke-width="1.5" stroke-linejoin="round"/>`;
  };
  const turret = (u, v) => {
    const [x, y] = at(u, v, 84);
    return drum(x, y, 1.9, 5, "url(#round)") + `<path d="M${r1(x - 2.2)} ${r1(y - 5)}L${r1(x)} ${r1(y - 11.5)}L${r1(x + 2.2)} ${r1(y - 5)}Z" fill="url(#gold)"/>`;
  };
  const [x, y] = at(0, 4, 84);
  return block(-35, -20, 8, 24, 45, 3) + block(20, 35, 8, 24, 45, 3) + block(-24, -10, 6, 20, 54, 3) + block(10, 24, 6, 20, 54, 3)
    + block(-11, 11, -7, 15, 60, 4)
    + block(-40, -25, -12, 4, 35, 3) + block(25, 40, -12, 4, 35, 3)
    + box(-12.5, 12.5, -8.5, 16.5, 58, 84, TOWER)
    + front(-12.5, -8.5, 58, rect(0, -26, 25, 26, "url(#gold)") + rect(1.6, -24.4, 21.8, 22.8, "#1d6b48") + dial(12.5, -13, 9.4, false) + rect(-0.8, -27, 26.6, 2, "#fff1cc") + rect(-0.8, -1, 26.6, 2, "#fff1cc"))
    + side(12.5, -8.5, 58, rect(0, -26, 25, 26, "#a87a30") + rect(1.6, -24.4, 21.8, 22.8, "#124731") + dial(12.5, -13, 9.4, true) + rect(0, -27, 25, 2, "#c4ad80") + rect(0, -1, 25, 2, "#c4ad80"))
    + turret(-11, 15) + turret(11, 15)
    + drum(x, y, 9, 4, "url(#round)") + `<path d="M${r1(x - 8.4)} ${r1(y - 4)}Q${r1(x - 7)} ${r1(y - 13)} ${r1(x - 2.6)} ${r1(y - 17)}H${r1(x + 2.6)}Q${r1(x + 7)} ${r1(y - 13)} ${r1(x + 8.4)} ${r1(y - 4)}A8.4 3 0 0 1 ${r1(x - 8.4)} ${r1(y - 4)}Z" fill="url(#jade)"/>`
    + drum(x, y - 17, 3.4, 2, "url(#gold)") + `<path d="M${r1(x - 2.2)} ${r1(y - 19)}L${r1(x - 0.6)} ${r1(y - 38)}H${r1(x + 0.6)}L${r1(x + 2.2)} ${r1(y - 19)}Z" fill="url(#gold)"/>`
    + `<circle cx="${r1(x)}" cy="${r1(y - 29)}" r="2" fill="#ffdf94"/><path d="M${r1(x - 3.6)} ${r1(y - 46)}a4.6 4.6 0 1 0 7.2 0a3.9 3.9 0 1 1 -7.2 0z" fill="#ffd36e"/>`
    + turret(-11, -7) + turret(11, -7)
    + box(-36, 36, -21, -7, 0, 17, TOWER)
    + front(-36, -21, 0, arches([7, 15, 23, 49, 57, 65], 5.4, 11, -2, "#fbeccb") + rect(28, -21, 16, 21, "url(#tower)") + arch(36, 11, 18.5, 0, "#fff1cc") + rect(-0.6, -18, 28.6, 1.8, "#fbeccb") + rect(44, -18, 28.6, 1.8, "#fbeccb"))
    + side(36, -21, 0, arches([4.5, 10], 4.4, 11, -2, "#b9a479") + rect(0, -18, 14, 1.8, "#b9a479"));
}

// Vaqtlar tartibida.
const BUILDINGS = [quba, qiblatayn, nabawi, ghamama, kaaba, clockTower];

const radial = (id, ...stops) => `<radialGradient id="${id}" cx=".35" cy=".3">${stops.map(([at, color]) => `<stop offset="${at}" stop-color="${color}"/>`).join("")}</radialGradient>`;
const linear = (id, way, ...stops) => `<linearGradient id="${id}" ${way}>${stops.map(([at, color]) => `<stop offset="${at}" stop-color="${color}"/>`).join("")}</linearGradient>`;
const DEFS = "<defs>"
  + radial("white", [0, "#fff"], [0.55, "#faf4e8"], [1, "#b3a282"]) + radial("green", [0, "#5fd394"], [0.45, "#178a4e"], [1, "#07371f"])
  + radial("silver", [0, "#fff"], [0.5, "#cfd2d3"], [1, "#74777a"]) + radial("cream", [0, "#fffaf0"], [0.5, "#ecdcbd"], [1, "#a18a62"])
  + radial("jade", [0, "#8fe0c0"], [0.5, "#2b8b6b"], [1, "#0e4433"]) + radial("dial", [0, "#fff"], [1, "#dff3dc"])
  + '<radialGradient id="gloss"><stop stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>'
  + linear("round", 'x2="1"', [0, "#e9dcc2"], [0.3, "#fffaf0"], [0.65, "#d8c8a9"], [1, "#8d7b5b"]) + linear("under", 'x2="1"', [0, "#c9b891"], [0.6, "#9a8661"], [1, "#6a5838"])
  + linear("cap", 'x2="1"', [0, "#fffaf0"], [0.45, "#e6d8bb"], [1, "#8f7c5a"]) + linear("bronze", 'x2="1"', [0, "#f7d68c"], [0.45, "#c58f35"], [1, "#6f4a12"])
  + linear("white-wall", 'x2="0" y2="1"', [0, "#fffaf0"], [1, "#dccdae"]) + linear("white-side", 'x2="0" y2="1"', [0, "#b9a88a"], [1, "#877656"])
  + linear("rose-wall", 'x2="0" y2="1"', [0, "#f7dfc4"], [1, "#cfa988"]) + linear("rose-side", 'x2="0" y2="1"', [0, "#ab8c70"], [1, "#775c45"])
  + linear("basalt", 'x2="0" y2="1"', [0, "#857a6c"], [1, "#574d42"]) + linear("basalt-side", 'x2="0" y2="1"', [0, "#51483e"], [1, "#322c25"]) + linear("plinth", 'x2="0" y2="1"', [0, "#8d8171"], [1, "#62574a"])
  + linear("tower", 'x2="0" y2="1"', [0, "#f7e6c3"], [1, "#cdb283"]) + linear("tower-side", 'x2="0" y2="1"', [0, "#a89067"], [1, "#776241"]) + linear("glass", 'x2="1" y2="1"', [0, "#a9d6d6"], [1, "#4c7f88"])
  + linear("lit", 'x2="0" y2="1"', [0, "#f2a53c"], [0.55, "#ffcf6f"], [1, "#fff0b5"])
  + linear("gold", 'x2="1"', [0, "#ffe9ae"], [1, "#cf9a3c"]) + linear("gold-dark", 'x2="1"', [0, "#b98a35"], [1, "#7e5a1c"]) + linear("door", 'x2="1" y2="1"', [0, "#ffe08c"], [1, "#b47f22"])
  + linear("cloth", 'x2="1" y2=".4"', [0, "#3a352e"], [1, "#171512"]) + linear("cloth2", 'x2="1"', [0, "#0c0b0a"], [1, "#211d19"]) + linear("marble", 'x2="1" y2="1"', [0, "#efe8d8"], [1, "#b5ab97"])
  + '<filter id="blur"><feGaussianBlur stdDeviation="8"/></filter><filter id="soft"><feGaussianBlur stdDeviation="5"/></filter>';

function buildingStop(i, next) {
  const r = next ? 58 : 52, e = r * 0.36, kind = next ? "-next" : "";
  let g = "";
  if (i === 4) for (let n = 0; n < 4; n++) g += `<ellipse class="ring" rx="${86 - n * 8}" ry="${32 - n * 3.2}"/>`; // mataf
  return g + `<ellipse class="shade" cx="6" cy="14" rx="${r * 1.12}" ry="${e * 1.2}" filter="url(#soft)"/>`
    + `<path d="M${-r} 0V9A${r} ${e} 0 0 0 ${r} 9V0Z" fill="url(#side${kind})"/><ellipse rx="${r}" ry="${e}" fill="url(#top${kind})" stroke="#e6c273"/>`
    + `<ellipse cx="7" cy="2" rx="${r * 0.84}" ry="${e * 0.8}" fill="#2b1d08" opacity=".32"/><g>${BUILDINGS[i]()}</g>`;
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
  tall: [84, 84, 103, 84, 98, 130],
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

// Miltillovchi yulduzlar: [eniga ulush, balandlik (xarita bo'yiga ulush), kattalik].
const STARS = [[0.74, -0.03, 12], [0.5, -0.01, 8], [0.33, 0.02, 11], [0.06, 0.04, 9], [0.56, 0.06, 13], [0.93, -0.045, 9], [0.7, 0.13, 8], [0.95, 0.19, 12],
  [0.04, 0.21, 11], [0.36, 0.29, 8], [0.12, 0.33, 9], [0.93, 0.44, 10], [0.6, 0.4, 8], [0.05, 0.56, 9], [0.95, 0.62, 8]];
const STAR = '<path d="M12 0C12.6 8.6 15.4 11.4 24 12C15.4 12.6 12.6 15.4 12 24C11.4 15.4 8.6 12.6 0 12C8.6 11.4 11.4 8.6 12 0Z" fill="#fff"/>';
const MOON = '<defs><linearGradient id="moon" x2="1" y2="1"><stop stop-color="#fffdf0"/><stop offset="1" stop-color="#f1cd7c"/></linearGradient></defs>'
  + '<path d="M15.5 2.2A10 10 0 1 0 21.8 15.6A8.4 8.4 0 0 1 15.5 2.2Z" fill="url(#moon)"/>';

// Yo'lda yuradigan bola (sozlamada tanlanadi), o'ngga qarab: yuzi chizilmaydi.
// Oyoq-qo'llari alohida qatlam, ularni style.css tebratadi. Qo'lida fonus.
const limb = (d, color, width) => `<path d="${d}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" fill="none"/>`;
const walker = ({ sleeve, sleeveFar, leg, legFar, body }) => [
  ["arm far", limb("M16 19L12.5 27", sleeveFar, 3.2)],
  ["leg far", limb("M15.6 29V38", legFar, 3.4) + limb("M14.6 39.6h4.4", "#3a2412", 2.6)],
  ["leg", limb("M16.4 29V38", leg, 3.6) + limb("M15.4 39.6h4.6", "#5a3619", 2.6)],
  ["torso", body],
  ["arm", limb("M16 19L22 25", sleeve, 3.4) + '<circle cx="22.6" cy="25.4" r="1.6" fill="#f0c39a"/><path d="M22.6 25.6v2.4" stroke="#b98a35"/>'
    + '<path d="M20.6 28.2h4l.9 5.6h-5.8z" fill="#ffdf8a" stroke="#a87a26" stroke-width=".9"/>'],
];
const WALKERS = {
  // Do'ppi, oq ko'ylak, yashil nimcha.
  boy: walker({ sleeve: "#fffaf0", sleeveFar: "#cfc4ad", leg: "#7d7260", legFar: "#5c5344",
    body: '<path d="M13 16Q16 14.4 19 16L21 31.5Q16 33.4 11 31.5Z" fill="#fffaf0" stroke="#b9a888" stroke-width=".5"/><path d="M12.8 16.2Q16 14.6 19.2 16.2L19.9 25.4Q16 26.6 12 25.4Z" fill="#1f8a58"/>'
      + '<path d="M18 15.4L18.6 25.7" stroke="#f0c463" stroke-width=".9"/><circle cx="16.4" cy="9.8" r="5.6" fill="#f0c39a"/><path d="M11 10.8Q10.6 6.4 13 6.4H17Q14.6 8.4 14.8 11.8Q13 14 11 10.8Z" fill="#33200f"/>'
      + '<circle cx="14.9" cy="10.8" r="1.2" fill="#e0aa7e"/><path d="M10.9 7.6L12 3.1Q16.4 1.1 20.6 3.1L21.9 7.6Q16.4 5.6 10.9 7.6Z" fill="#17352a"/><path d="M12.6 6.2l1.3-2 1.3 1.6 1.3-1.9 1.3 1.9 1.3-1.6 1.2 2" fill="none" stroke="#fff" stroke-width=".8"/>' }),
  // Pushti ro'mol, uzun ko'ylak.
  girl: walker({ sleeve: "#b06fd0", sleeveFar: "#6d3f88", leg: "#f3e6f5", legFar: "#c9b4cf",
    body: '<path d="M13.2 16Q16 14.6 18.8 16L22.8 34.6Q16 37 9.2 34.6Z" fill="#9a56bd" stroke="#6d3f88" stroke-width=".5"/><path d="M9.6 33L9.2 34.6Q16 37 22.8 34.6L22.4 33Q16 35.2 9.6 33Z" fill="#f0c463"/>'
      + '<path d="M16.6 3.4C10.8 3.2 9.8 8 10.4 12Q10.8 16.6 9.6 21Q14.6 23.4 19.6 20.6Q19.6 17.6 20.6 15.4C23 12.6 22.6 3.8 16.6 3.4Z" fill="#ffb3cc"/><path d="M10.4 12Q10.8 16.6 9.6 21Q11.6 22 13.4 22Q14 17 12.6 12Z" fill="#e58aad"/>'
      + '<path d="M17.4 5.6C21.4 5.8 22.4 9.6 21.4 12.4Q20 15 17.8 14.4Q15.4 9.8 17.4 5.6Z" fill="#f0c39a"/>' }),
};

function stopArt(map, look, i, next, past) {
  const { x, y } = point(map, i + 1);
  return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${(SIZES[i] * map.size).toFixed(3)})">${look.stop(i, next, past)}</g>`;
}

const passedArt = (map, look, to, from = 0) => `<path d="${road(map, from, to, 13)}" fill="${look.halo}" opacity=".35"/>`
  + `<path d="${road(map, from, to, 9)}" fill="url(#passed)"/><path d="${road(map, from, to, 2)}" fill="${look.shine}" opacity=".6"/>`;
