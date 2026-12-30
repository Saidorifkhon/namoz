"use strict";
// Matn va vaqtlar times.json da (bot yaratadi). Hech narsa yuborilmaydi: Telegram
// manzil oxiriga qo'shadigan foydalanuvchi ma'lumoti o'qilmaydi ham.

const $ = (id) => document.getElementById(id);
const FIELDS = [0, 2, 3, 4, 5]; // 30 kunlik jadvalda quyosh yo'q
const DAYS = 30;
const VIEWS = ["today", "month", "settings"];
// Pastki menyu va sozlama yozuvlari: menyu tartibida, keyin hudud, til va "ertaga".
const LABELS = {
  uz: ["Bugun", "30 kun", "Sozlama", "Hudud", "Til", "ertaga"],
  cyr: ["Бугун", "30 кун", "Созлама", "Ҳудуд", "Тил", "эртага"],
  ru: ["Сегодня", "30 дней", "Настройки", "Регион", "Язык", "завтра"],
  en: ["Today", "30 days", "Settings", "Region", "Language", "tomorrow"],
};
let data, lang, region, drawn, target;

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

function drawToday(t, times, date, next) {
  if (!times) return el("p", t.no_day);
  const tiles = el("div", undefined, "tiles");
  times.forEach((at, i) => {
    const tile = el("div", undefined, "tile");
    const name = el("div", undefined, "k");
    const value = el("div", at, "v");
    name.append(el("span", t.prayers[i]));
    if (i === next?.index) {
      tile.className = "tile next";
      tile.setAttribute("aria-current", "time");
      const left = el("span", timeLeft(next), "left");
      left.id = "left";
      name.append(left);
      if (next.date !== date) value.replaceChildren(next.at, " ", el("small", LABELS[lang][5]));
    }
    tile.append(name, value);
    tiles.append(tile);
  });
  return tiles;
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
    if (days[date]) row.append(...FIELDS.map((f) => el("td", days[date][f])));
    else {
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

function draw() {
  const { date, time } = now();
  const t = data.texts[lang];
  const r = data.regions[region];
  const days = data.times[r.id];
  drawn = date;
  target = upcoming(days, date, time);
  document.documentElement.lang = t.html_lang;
  document.title = r.title[lang];
  $("title").textContent = r.title[lang];
  $("date").textContent = dateText(t, date);
  $("today").replaceChildren(drawToday(t, days[date], date, target));
  $("month-title").textContent = capital(t.month_title);
  $("month").replaceChildren(...drawMonth(t, days, date));
  document.querySelectorAll("nav span").forEach((span, i) => { span.textContent = LABELS[lang][i]; });
  $("region-label").textContent = LABELS[lang][3];
  $("lang-label").textContent = LABELS[lang][4];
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
  else if (target && $("left")) $("left").textContent = timeLeft(target);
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
  dragMenu(document.querySelector("nav"));
  for (const button of document.querySelectorAll("nav button")) button.onclick = () => show(button.dataset.view);
  draw();
  show("today");
  document.querySelector("nav").hidden = false;
  document.querySelector(".title svg").removeAttribute("hidden");
  tick();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
}

start().catch(() => {
  $("title").textContent = "Юклаб бўлмади. Не удалось загрузить. Could not load.";
});
