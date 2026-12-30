"use strict";
// Matn va vaqtlar times.json da (bot yaratadi). Hech narsa yuborilmaydi: Telegram
// manzil oxiriga qo'shadigan foydalanuvchi ma'lumoti o'qilmaydi ham.

const $ = (id) => document.getElementById(id);
const FIELDS = [0, 2, 3, 4, 5]; // 30 kunlik jadvalda quyosh yo'q
const DAYS = 30;
const VIEWS = ["today", "month", "settings"];
// Pastki menyu va sozlama yozuvlari: menyu tartibida, keyin hudud va til.
const LABELS = {
  uz: ["Bugun", "30 kun", "Sozlama", "Hudud", "Til"],
  cyr: ["Бугун", "30 кун", "Созлама", "Ҳудуд", "Тил"],
  ru: ["Сегодня", "30 дней", "Настройки", "Регион", "Язык"],
  en: ["Today", "30 days", "Settings", "Region", "Language"],
};
let data, lang, region, drawn;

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

function drawToday(t, times, time) {
  if (!times) return el("p", t.no_day);
  const next = times.findIndex((at) => at > time);
  const tiles = el("div", undefined, "tiles");
  times.forEach((at, i) => {
    const tile = el("div", undefined, i === next ? "tile next" : "tile");
    if (i === next) tile.setAttribute("aria-current", "time");
    tile.append(el("div", t.prayers[i], "k"), el("div", at, "v"));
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

function show(view) {
  for (const name of VIEWS) $(`view-${name}`).hidden = name !== view;
  for (const button of document.querySelectorAll("nav button")) {
    button.setAttribute("aria-current", button.dataset.view === view);
  }
  scrollTo(0, 0);
}

function draw() {
  const { date, time } = now();
  drawn = date + time;
  const t = data.texts[lang];
  const r = data.regions[region];
  const days = data.times[r.id];
  document.documentElement.lang = t.html_lang;
  document.title = r.title[lang];
  $("title").textContent = r.title[lang];
  $("date").textContent = dateText(t, date);
  $("today").replaceChildren(drawToday(t, days[date], time));
  $("month-title").textContent = capital(t.month_title);
  $("month").replaceChildren(...drawMonth(t, days, date));
  document.querySelectorAll("nav span").forEach((span, i) => { span.textContent = LABELS[lang][i]; });
  $("region-label").textContent = LABELS[lang][3];
  $("lang-label").textContent = LABELS[lang][4];
  $("source").textContent = `${t.source}:`;
  $("region").replaceChildren(...Object.entries(data.regions).map(([key, item]) =>
    new Option(item.name[lang], key, false, key === region)));
  $("lang").replaceChildren(...Object.entries(data.texts).map(([key, item]) =>
    new Option(item.lang_name, key, false, key === lang)));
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
  $("region").onchange = (e) => { region = e.target.value; remember("namoz-region", region); draw(); };
  $("lang").onchange = (e) => { lang = e.target.value; remember("namoz-lang", lang); draw(); };
  for (const button of document.querySelectorAll("nav button")) button.onclick = () => show(button.dataset.view);
  draw();
  show("today");
  document.querySelector("nav").hidden = false;
  // Daqiqa almashganda keyingi vaqt (yarim tunda sana ham) yangilanadi; ro'yxat ochiq bo'lsa kutadi.
  setInterval(() => {
    const { date, time } = now();
    if (drawn !== date + time && document.activeElement?.tagName !== "SELECT") draw();
  }, 5000);
}

start().catch(() => {
  $("title").textContent = "Юклаб бўлмади. Не удалось загрузить. Could not load.";
});
