"use strict";

/* ════════════════════════════════════════════════════════════
   THEME — Auto / Gelap / Terang
   Dimuat di <head> (tanpa defer) supaya data-theme sudah terpasang
   sebelum halaman dilukis → tidak ada kedipan tema.
   ════════════════════════════════════════════════════════════ */
const THEME_VALUES = ["auto", "dark", "light"];
const THEME_LABEL = { auto: "Auto", dark: "Gelap", light: "Terang" };
const THEME_META = { dark: "#0f1115", light: "#f4f6fb" };

function systemTheme() {
  try {
    if (typeof window.matchMedia === "function") {
      return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
    }
  } catch {}
  return "dark";
}

function resolveTheme(pref) {
  return pref === "light" || pref === "dark" ? pref : systemTheme();
}

/* Terapkan tema ke <html data-theme> + meta theme-color. Return tema aktual (light/dark). */
function applyTheme(pref) {
  const actual = resolveTheme(pref);
  document.documentElement.dataset.theme = actual;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEME_META[actual]);
  return actual;
}

/* Pra-paint: baca preferensi tersimpan langsung dari localStorage. */
(function initTheme() {
  let pref = "auto";
  try {
    const c = JSON.parse(localStorage.getItem("aipocket.config.v1") || "{}");
    if (c && typeof c.theme === "string") pref = c.theme;
  } catch {}
  applyTheme(pref);
})();

/* Kalau preferensi Auto, ikuti perubahan tema sistem tanpa reload. */
(function watchSystemTheme() {
  if (typeof window.matchMedia !== "function") return;
  let mq;
  try {
    mq = window.matchMedia("(prefers-color-scheme: light)");
  } catch {
    return;
  }
  const onChange = () => {
    let pref = "auto";
    try {
      if (typeof cfg !== "undefined" && cfg) pref = cfg.theme || "auto";
    } catch {}
    if (pref === "auto") {
      applyTheme("auto");
      try {
        if (typeof renderThemeSeg === "function") renderThemeSeg();
      } catch {}
    }
  };
  if (mq.addEventListener) mq.addEventListener("change", onChange);
  else if (mq.addListener) mq.addListener(onChange);
})();
