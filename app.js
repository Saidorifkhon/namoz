"use strict";
// Matn va vaqtlar times.json da (bot yaratadi). Hech narsa yuborilmaydi: Telegram
// manzil oxiriga qo'shadigan foydalanuvchi ma'lumoti o'qilmaydi ham.

const $ = (id) => document.getElementById(id);
const FIELDS = [0, 2, 3, 4, 5]; // 30 kunlik jadvalda quyosh yo'q
const DAYS = 30;
const VIEWS = ["today", "month", "settings"];
// Pastki menyu va sozlama yozuvlari: menyu tartibida, keyin hudud, til, "ertaga", qolgan vaqt, ko'rinish va yo'ldagi bola.
const LABELS = {
  uz: ["Bugun", "30 kun", "Sozlama", "Hudud", "Til", "ertaga", "{} qoldi", "Koʻrinish", "Yoʻlda kim yuradi", "Oʻgʻil bola", "Qiz bola"],
  cyr: ["Бугун", "30 кун", "Созлама", "Ҳудуд", "Тил", "эртага", "{} қолди", "Кўриниш", "Йўлда ким юради", "Ўғил бола", "Қиз бола"],
  ru: ["Сегодня", "30 дней", "Настройки", "Регион", "Язык", "завтра", "ещё {}", "Вид", "Кто идёт по дороге", "Мальчик", "Девочка"],
  en: ["Today", "30 days", "Settings", "Region", "Language", "tomorrow", "{} left", "Look", "Who walks the road", "Boy", "Girl"],
};
let data, lang, region, look, walks, drawn, target, scene;

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function telegram(event) {
  const proxy = window.TelegramWebviewProxy;
  if (proxy) proxy.postEvent(event, "{}");
  else if (window.parent !== window) {
    window.parent.postMessage(JSON.stringify({ eventType: event, eventData: {} }), "https://web.telegram.org");
  }
}

function remembered(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

function remember(key, value) {
  try { localStorage.setItem(key, value); } catch { /* shaxsiy rejimda saqlanmaydi */ }
}

// Telefon qaysi vaqt mintaqasida bo'lsa ham Toshkent vaqti (UTC+5, yozgi vaqt yo'q).
function now() {
  const iso = new Date(Date.now() + 5 * 3600e3).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

function addDays(date, count) {
  return new Date(Date.parse(date) + count * 864e5).toISOString().slice(0, 10);
}

function dateText(t, date) {
  const d = new Date(date);
  return t.date.replace("{day}", d.getUTCDate())
    .replace("{month}", t.months_in_date[d.getUTCMonth()])
    .replace("{weekday}", t.weekdays[(d.getUTCDay() + 6) % 7]);
}

// Juma kuni peshin (2) o'rnida juma namozi, vaqti o'sha. Nomi times.json da bo'lmasa bo'sh.
const juma = (t, date, field) => (field === 2 && new Date(date).getUTCDay() === 5 && t.juma) || "";

const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// Hali kirmagan eng yaqin vaqt; xuftondan keyin bu ertangi bomdod.
function upcoming(days, date, time) {
  const index = days[date] ? days[date].findIndex((at) => at > time) : -1;
  if (index >= 0) return { index, date, at: days[date][index] };
  const tomorrow = addDays(date, 1);
  return days[date] && days[tomorrow] ? { index: 0, date: tomorrow, at: days[tomorrow][0] } : null;
}

// Keyingi vaqtdan oldingisi; bomdoddan oldin bu kechagi xufton. Kechagi kun faylda
// bo'lmasa bugungi xufton vaqti olinadi (farqi bir-ikki daqiqa).
function previous(days, date, next) {
  if (next.date !== date) return { index: 5, date, at: days[date][5] };
  if (next.index) return { index: next.index - 1, date, at: days[date][next.index - 1] };
  const yesterday = addDays(date, -1);
  return { index: 5, date: yesterday, at: (days[yesterday] || days[date])[5] };
}

// Toshkent vaqtidagi lahza, millisekundda.
const moment = ({ date, at }) => Date.parse(`${date}T${at}:00+05:00`);

// Ikki vaqt orasining qancha qismi o'tgani: 0 dan 1 gacha.
function progress(from, to) {
  return Math.min(1, Math.max(0, (Date.now() - moment(from)) / (moment(to) - moment(from))));
}

// Qolgan vaqt soat:daqiqa:soniya ko'rinishida, telefon mintaqasidan qat'i nazar.
function timeLeft(next) {
  const left = Math.max(0, Math.ceil((moment(next) - Date.now()) / 1000));
  return [left / 3600, left / 60 % 60, left % 60]
    .map((n, i) => String(Math.floor(n)).padStart(i ? 2 : 1, "0")).join(":");
}

function svg(art, map, className) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  node.setAttribute("viewBox", `0 0 ${map.width} ${map.height}`);
  node.setAttribute("aria-hidden", "true");
  node.setAttribute("class", className);
  node.innerHTML = art; // faqat map.js chizmalari, times.json matni emas
  return node;
}

// Oy va yulduzlar: har biri kichik alohida qatlam, faqat shaffofligi o'zgaradi.
function sky(map) {
  const box = el("div", undefined, "sky"), unit = { width: 24, height: 24 };
  // Oy kirish yo'li bilan ikkinchi bekat tepasi orasida: sarlavha uzun bo'lsa ham to'silmaydi.
  const x = map.width * 0.9, road = point(map, 0.2), mosque = point(map, 2);
  const top = road.y + 20 * road.k, bottom = mosque.y - LOOKS[look].tall[1] * SIZES[1] * map.size;
  const moon = el("div", undefined, "moonbox");
  moon.style.left = `${x}px`;
  moon.style.top = `${(top + bottom) / 2}px`;
  moon.style.width = moon.style.height = `${Math.min(38, (bottom - top) * 0.6)}px`;
  moon.append(el("i", undefined, "moonlight"), svg(MOON, unit, "moon"));
  box.append(moon);
  STARS.forEach(([x, y, size], i) => {
    const star = svg(STAR, unit, "spark");
    star.style.left = `${x * map.width}px`;
    star.style.top = `${y * map.height}px`;
    star.style.width = star.style.height = `${size}px`;
    star.style.animationDuration = `${1.7 + i * 7 % 5 * 0.45}s`;
    star.style.animationDelay = `${-i * 0.83}s`;
    box.append(star);
  });
  return box;
}

function drawToday(t, times, date, next) {
  if (!times) return el("p", t.no_day);
  // Xarita sarlavha bilan pastki menyu orasiga moslanadi; juda past ekranda aylantiriladi.
  const top = $("date").getBoundingClientRect().bottom + scrollY;
  const map = layout(Math.min(440, document.documentElement.clientWidth), innerHeight - top - 154, next?.index);
  const box = el("div", undefined, "map");
  box.style.width = `${map.width}px`;
  box.style.height = `${map.height}px`;
  const nextIndex = next ? next.index : -1;
  const passed = (i) => !next || next.date !== date || i < nextIndex;
  const glow = el("div", undefined, "glow"), ball = el("div", undefined, "ball");
  const child = el("div", undefined, "child"); // aylanish shu yerda: .ball siljishi aks etmasin
  child.append(el("i", undefined, "lamp"), ...WALKERS[walks].map(([name, art]) => svg(art, { width: 32, height: 42 }, name)));
  ball.append(child);
  const stops = times.map((_, i) => stopArt(map, LOOKS[look], i, i === nextIndex, passed(i))).join("");
  box.append(sky(map), svg(groundArt(map, LOOKS[look]), map, "ground"), svg("", map, "passed"), glow, svg(stops, map, "stops"));
  times.forEach((at, i) => {
    const isNext = i === nextIndex;
    const { x, y } = point(map, i + 1);
    const label = el("div", undefined, `stop${isNext ? " next" : passed(i) ? " past" : ""}`);
    const name = el("div", juma(t, date, i) || t.prayers[i], "k");
    label.append(name, el("div", isNext ? next.at : at, "v"));
    if (isNext) {
      label.setAttribute("aria-current", "time");
      if (next.date !== date) name.append(`, ${LABELS[lang][5]}`);
      const left = el("div", undefined, "left");
      const clock = el("span", timeLeft(next));
      clock.id = "left";
      left.append(...LABELS[lang][6].split("{}").flatMap((part, n) => (n ? [clock, part] : [part])));
      label.append(left);
      glow.style.left = `${x}px`;
      glow.style.top = `${y - 34 * map.size}px`;
      glow.style.width = glow.style.height = `${230 * map.size}px`;
    }
    box.append(label);
  });
  if (!next) glow.hidden = true;
  const dots = el("button", undefined, "dots");
  dots.setAttribute("aria-label", LABELS[lang][7]);
  dots.append(...Object.keys(LOOKS).map((key) => el("i", undefined, key === look ? "on" : undefined)));
  dots.onclick = () => changeLook(1);
  box.append(ball, dots);
  scene = { map, box, ball, from: next && previous(data.times[data.regions[region].id], date, next) };
  moveBall();
  return box;
}

// Yozuvlar o'lchami ekranga chiqqandan keyin ma'lum bo'ladi.
function placeLabels() {
  if (!scene || $("view-today").hidden) return;
  const { map, box } = scene;
  const next = target ? target.index : -1;
  box.querySelectorAll(".stop").forEach((label, i) => {
    const { x } = point(map, i + 1);
    const start = LOOKS[look].radius(i, i === next) * SIZES[i] * map.size + 8;
    const spot = labelSpot(map, LOOKS[look], i, start, label.offsetWidth, label.offsetHeight, i === next - 1);
    label.style[i % 2 ? "right" : "left"] = `${(i % 2 ? map.width - x : x) + spot.gap}px`;
    label.style.top = `${spot.y}px`;
  });
}

// Oltin yo'l va bola: hozirgi lahza oldingi va keyingi vaqt orasining qayerida bo'lsa, o'sha yerda.
function moveBall() {
  if (!scene) return;
  const { map, box, ball, from } = scene;
  ball.hidden = !target;
  const s = target ? place(target.index, progress(from, target)) : 6;
  const { x, y } = point(map, s);
  ball.style.transform = `translate(${x.toFixed(2)}px, ${(y - 7 * map.size).toFixed(2)}px)`;
  if (target) ball.classList.toggle("left-way", map.xs[target.index + 1] < map.xs[target.index]);
  // Xuftondan keyin bugungi yo'l to'la qoladi, yarim tunda bo'shaydi.
  const night = target && target.date !== drawn ? 6 : 0;
  box.querySelector(".passed").innerHTML = passedArt(map, LOOKS[look], s) + (night ? passedArt(map, LOOKS[look], night, 1) : "");
}

function drawMonth(t, days, start) {
  const head = el("tr", undefined, "head");
  head.append(el("th"), ...t.short.map((name) => el("th", name)));
  const rows = [head];
  for (let i = 0; i < DAYS; i++) {
    const date = addDays(start, i);
    const day = Number(date.slice(8));
    if (!i || day === 1) {
      const name = el("tr", undefined, "name");
      const cell = el("th", capital(t.months[Number(date.slice(5, 7)) - 1]));
      cell.colSpan = 6;
      name.append(cell);
      rows.push(name);
    }
    const row = el("tr", undefined, i ? undefined : "today");
    row.append(el("td", day));
    if (days[date]) {
      row.append(...FIELDS.map((f) => {
        const cell = el("td", days[date][f]), name = juma(t, date, f);
        if (name) cell.append(el("small", name));
        return cell;
      }));
    } else {
      const cell = el("td", t.no_data);
      cell.colSpan = 5;
      row.append(cell);
    }
    rows.push(row);
  }
  return rows;
}

const calm = matchMedia("(prefers-reduced-motion: reduce)");

// Yangi ekran bosilgan tomondan yumshoq suriladi; shift = 0 bo'lsa faqat xiralikdan chiqadi.
function slide(node, shift) {
  if (calm.matches || !node.animate) return;
  node.animate([{ opacity: 0, transform: `translateX(${shift}px)` }, { opacity: 1, transform: "none" }],
    { duration: 380, easing: "cubic-bezier(.32,.72,0,1)" });
}

let current;
function show(view) {
  if (view === current) return scrollTo({ top: 0, behavior: "smooth" });
  const step = VIEWS.indexOf(view) - VIEWS.indexOf(current);
  document.querySelector("nav").style.setProperty("--i", VIEWS.indexOf(view));
  for (const name of VIEWS) $(`view-${name}`).hidden = name !== view;
  for (const button of document.querySelectorAll("nav button")) {
    button.setAttribute("aria-current", button.dataset.view === view);
  }
  if (view === "today") placeLabels(); // boshqa bo'limda til yoki o'lcham o'zgargan bo'lishi mumkin
  scrollTo(0, 0);
  if (current) slide($(`view-${view}`), Math.sign(step) * 48);
  current = view;
}

// Flot panellaridagidek: belgini barmoq bilan surib ham bo'lim almashadi.
function dragMenu(nav) {
  let from = null, moved = false, late = -1e9;
  const at = (e) => {
    const box = nav.getBoundingClientRect();
    return Math.min(2, Math.max(0, (e.clientX - box.left) / box.width * 3 - 0.5));
  };
  const end = () => {
    from = null;
    nav.classList.remove("held", "drag");
    nav.style.setProperty("--i", VIEWS.indexOf(current));
  };
  nav.addEventListener("pointerdown", (e) => {
    if (e.isPrimary && e.button === 0) { from = e.clientX; moved = false; nav.classList.add("held"); }
  });
  nav.addEventListener("pointermove", (e) => {
    if (from === null || !e.isPrimary) return;
    if (!moved && Math.abs(e.clientX - from) > 8) {
      moved = true;
      nav.classList.add("drag");
      nav.setPointerCapture(e.pointerId);
    }
    if (moved) nav.style.setProperty("--i", at(e).toFixed(3));
  });
  addEventListener("pointerup", (e) => {
    if (from === null) return;
    if (moved) { late = performance.now(); show(VIEWS[Math.round(at(e))]); }
    end();
  });
  nav.addEventListener("pointercancel", end);
  // Surishdan keyin brauzer yuboradigan bosish boshqa bo'limni ochmasin.
  nav.addEventListener("click", (e) => { if (performance.now() - late < 400) e.stopPropagation(); }, true);
}

// Ikki ko'rinish: xaritani yonga surganda (yoki nuqtalar bosilganda) almashadi.
function changeLook(way) {
  look = look === "discs" ? "mosques" : "discs";
  remember("namoz-look", look);
  document.documentElement.dataset.look = look;
  draw();
  slide($("today"), way * innerWidth * 0.6);
}

function swipeLooks(node) {
  let from = null, shift = 0;
  const end = (e) => {
    if (from === null) return;
    from = null;
    node.style.transform = "";
    if (e.type === "pointerup" && Math.abs(shift) > 50) changeLook(-Math.sign(shift));
    else if (shift && !calm.matches) node.animate([{ transform: `translateX(${shift}px)` }, { transform: "none" }], { duration: 250, easing: "ease-out" });
  };
  node.addEventListener("pointerdown", (e) => {
    if (e.isPrimary && e.button === 0) { from = e.clientX; shift = 0; }
  });
  addEventListener("pointermove", (e) => {
    if (from === null || !e.isPrimary) return;
    const moved = e.clientX - from;
    if (!shift && Math.abs(moved) < 8) return;
    shift = moved;
    node.style.transform = `translateX(${shift}px)`;
  });
  addEventListener("pointerup", end);
  addEventListener("pointercancel", end);
}

function draw() {
  const { date, time } = now();
  const t = data.texts[lang];
  const r = data.regions[region];
  const days = data.times[r.id];
  drawn = date;
  target = upcoming(days, date, time);
  scene = null;
  document.documentElement.lang = t.html_lang;
  document.title = r.title[lang];
  $("title").textContent = r.title[lang];
  $("date").textContent = dateText(t, date);
  $("today").replaceChildren(drawToday(t, days[date], date, target));
  placeLabels();
  $("month-title").textContent = capital(t.month_title);
  $("month").replaceChildren(...drawMonth(t, days, date));
  document.querySelectorAll("nav span").forEach((span, i) => { span.textContent = LABELS[lang][i]; });
  $("region-label").textContent = LABELS[lang][3];
  $("lang-label").textContent = LABELS[lang][4];
  $("walker-label").textContent = LABELS[lang][8];
  $("walker").replaceChildren(...Object.keys(WALKERS).map((key, i) =>
    new Option(`${["👦", "👧"][i]} ${LABELS[lang][9 + i]}`, key, false, key === walks)));
  $("source").textContent = `${t.source}:`;
  for (const id of ["region", "title-region"]) {
    $(id).replaceChildren(...Object.entries(data.regions).map(([key, item]) =>
      new Option(item.name[lang], key, false, key === region)));
  }
  $("title-region").setAttribute("aria-label", LABELS[lang][3]);
  $("lang").replaceChildren(...Object.entries(data.texts).map(([key, item]) =>
    new Option(item.lang_name, key, false, key === lang)));
}

// Vaqt kirganda yoki sana almashganda ekran qayta chiziladi (ro'yxat ochiq bo'lsa kutadi),
// qolgan paytda faqat hisoblagich yangilanadi: aks holda yorug'lik har safar boshidan boshlanardi.
function refresh() {
  const { date, time } = now();
  const passed = target && target.date + target.at <= date + time;
  if ((passed || drawn !== date) && document.activeElement?.tagName !== "SELECT") draw();
  else if (target && $("left")) {
    $("left").textContent = timeLeft(target);
    moveBall();
  }
}

function tick() {
  refresh();
  setTimeout(tick, 1000 - Date.now() % 1000);
}

function choose(key, name, allowed, fallback) {
  const asked = new URLSearchParams(location.search).get(name);
  const value = [asked, remembered(key), fallback].find((v) => v && Object.keys(allowed).includes(v));
  if (value === asked) remember(key, value);
  return value;
}

async function start() {
  telegram("web_app_ready");
  telegram("web_app_expand");
  const response = await fetch("times.json", { cache: "no-cache" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  data = await response.json();
  lang = choose("namoz-lang", "l", data.texts, "cyr");
  look = choose("namoz-look", "v", LOOKS, "mosques");
  walks = choose("namoz-walker", "w", WALKERS, "boy");
  document.documentElement.dataset.look = look;
  region = choose("namoz-region", "r", data.regions, "toshkent_sh");
  const changed = (e) => {
    e.target.blur();
    draw();
    slide(document.querySelector("main"), 0);
  };
  for (const id of ["region", "title-region"]) {
    $(id).onchange = (e) => { region = e.target.value; remember("namoz-region", region); changed(e); };
  }
  $("lang").onchange = (e) => { lang = e.target.value; remember("namoz-lang", lang); changed(e); };
  $("walker").onchange = (e) => { walks = e.target.value; remember("namoz-walker", walks); changed(e); };
  swipeLooks($("today"));
  dragMenu(document.querySelector("nav"));
  for (const button of document.querySelectorAll("nav button")) button.onclick = () => show(button.dataset.view);
  draw();
  show("today");
  document.querySelector("nav").hidden = false;
  document.querySelector(".title svg").removeAttribute("hidden");
  tick();
  let size = `${innerWidth} ${innerHeight}`;
  addEventListener("resize", () => {
    if (size === `${innerWidth} ${innerHeight}`) return;
    size = `${innerWidth} ${innerHeight}`;
    if (document.activeElement?.tagName !== "SELECT") draw();
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
}

start().catch(() => {
  $("title").textContent = "Юклаб бўлмади. Не удалось загрузить. Could not load.";
});
