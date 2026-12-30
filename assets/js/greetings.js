"use strict";

/* ════════════════════════════════════════════════════════════
   SAPAAN DINAMIS — satu tempat untuk semua daftar teks judul besar
   ════════════════════════════════════════════════════════════ */
const GREETINGS = {
  chat: {
    general: [
      { p: "Mau bahas", e: "apa?" },
      { p: "Lagi kepikiran", e: "apa?" },
      { p: "Ada yang bisa", e: "dibantu?" },
    ],
    pagi: [{ p: "Pagi! Mulai dari", e: "mana?" }],
    siang: [{ p: "Siang! Lagi ngerjain", e: "apa?" }],
    sore: [{ p: "Sore! Mau lanjut", e: "apa?" }],
    malam: [{ p: "Malem! Mau bahas", e: "apa?" }],
  },
  img: [
    { p: "Mau gambar", e: "apa?" },
    { p: "Ada ide visual", e: "apa?" },
    { p: "Imajinasiin", e: "apa nih?" },
  ],
  rapat: [
    { p: "Mau mutusin", e: "apa?" },
    { p: "Lagi bimbang soal", e: "apa?" },
    { p: "Apa yang mau", e: "diadu?" },
  ],
};

const GREETING_KEY = "aipocket.greetings.v1";
let greetingLast = {};
try {
  const saved = JSON.parse(localStorage.getItem(GREETING_KEY) || "{}");
  if (saved && typeof saved === "object") greetingLast = saved;
} catch {}
let greetingCurrent = {};

function greetingPeriod(date) {
  const h = (date || new Date()).getHours();
  if (h >= 4 && h < 11) return "pagi";
  if (h >= 11 && h < 15) return "siang";
  if (h >= 15 && h < 18) return "sore";
  return "malam";
}

function greetingPool(screen, date) {
  if (screen === "chat") {
    const g = GREETINGS.chat;
    return g.general.concat(g[greetingPeriod(date)] || []);
  }
  return GREETINGS[screen] || GREETINGS.chat.general;
}

function greetingId(item) {
  return item.p + " " + item.e;
}

/* Pilih acak dari daftar layar + sapaan waktu; tidak sama dengan yang terakhir tampil. */
function pickGreeting(screen, date) {
  const pool = greetingPool(screen, date);
  const last = greetingLast[screen];
  let choices = pool.filter((item) => greetingId(item) !== last);
  if (!choices.length) choices = pool;
  const pick = choices[Math.floor(Math.random() * choices.length)] || pool[0];
  greetingCurrent[screen] = pick;
  greetingLast[screen] = greetingId(pick);
  try {
    localStorage.setItem(GREETING_KEY, JSON.stringify(greetingLast));
  } catch {}
  return pick;
}

function currentGreeting(screen) {
  return greetingCurrent[screen] || pickGreeting(screen);
}

function greetingHtml(item) {
  const g = item || GREETINGS.chat.general[0];
  return '<span class="g-plain">' + esc(g.p) + '</span> <span class="em">' + esc(g.e) + "</span>";
}

function renderGreetingInto(node, item) {
  if (!node) return;
  node.innerHTML = greetingHtml(item);
}
