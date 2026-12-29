import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { bootApp, ROOT } from "./helpers/app.mjs";

function stubMatchMedia(w, light) {
  const state = { light };
  const listeners = [];
  w.matchMedia = (q) => ({
    matches: q.includes("prefers-color-scheme: light") ? state.light : !state.light,
    media: q,
    addEventListener: (_e, cb) => listeners.push(cb),
    removeEventListener: () => {},
    addListener: (cb) => listeners.push(cb),
    removeListener: () => {},
  });
  return {
    fire(nextLight) {
      state.light = nextLight;
      for (const cb of listeners) cb({ matches: state.light });
    },
  };
}

test("tema default: cfg.theme auto mengikuti tema sistem (gelap)", async () => {
  const app = bootApp({
    beforeParse(w) {
      stubMatchMedia(w, false);
    },
  });
  try {
    await app.sleep(20);
    assert.equal(app.w.eval("cfg.theme"), "auto");
    assert.equal(app.w.document.documentElement.dataset.theme, "dark");
    assert.equal(
      app.w.document.querySelector('meta[name="theme-color"]').getAttribute("content"),
      "#0f1115"
    );
    app.click("#btnSettings");
    assert.equal(
      app.$('#themeSeg button[data-theme-choice="auto"]').classList.contains("on"),
      true
    );
    assert.match(app.$("#themeHint").textContent, /sekarang: gelap/);
  } finally {
    app.w.close();
  }
});

test("klik Terang / Gelap / Auto: atribut <html>, meta, segmen aktif, dan localStorage", async () => {
  const app = bootApp();
  try {
    await app.sleep(20);
    const { w, d, $, click } = app;
    click("#btnSettings");

    click('#themeSeg button[data-theme-choice="light"]');
    assert.equal(w.eval("cfg.theme"), "light");
    assert.equal(d.documentElement.dataset.theme, "light");
    assert.equal(d.querySelector('meta[name="theme-color"]').getAttribute("content"), "#f4f6fb");
    assert.equal($('#themeSeg button[data-theme-choice="light"]').classList.contains("on"), true);
    assert.equal($('#themeSeg button[data-theme-choice="auto"]').classList.contains("on"), false);
    assert.equal(
      $('#themeSeg button[data-theme-choice="light"]').getAttribute("aria-pressed"),
      "true"
    );
    assert.match($("#themeHint").textContent, /Tema Terang/);
    assert.equal(JSON.parse(w.localStorage.getItem("aipocket.config.v1")).theme, "light");
    assert.match(app.toastTxt(), /Tema Terang diterapkan/);

    click('#themeSeg button[data-theme-choice="dark"]');
    assert.equal(d.documentElement.dataset.theme, "dark");
    assert.equal(w.eval("cfg.theme"), "dark");
    assert.equal(JSON.parse(w.localStorage.getItem("aipocket.config.v1")).theme, "dark");

    // Tutup tanpa Simpan: tema tetap tersimpan (langsung berlaku), provider draft tetap batal
    app.setVal("#setProvName", "Draft Batal");
    click('#themeSeg button[data-theme-choice="light"]');
    d.querySelector("#sheet .mask[data-close]").dispatchEvent(
      new w.MouseEvent("click", { bubbles: true })
    );
    assert.equal($("#sheet").classList.contains("on"), false);
    assert.equal(w.eval("cfg.theme"), "light");
    assert.notEqual(w.eval("activeProvider().name"), "Draft Batal");
    assert.equal(JSON.parse(w.localStorage.getItem("aipocket.config.v1")).theme, "light");
  } finally {
    app.w.close();
  }
});

test("preferensi tersimpan dipakai sebelum render (tanpa kedip tema)", async () => {
  const app = bootApp({
    beforeParse(w) {
      w.localStorage.setItem("aipocket.config.v1", JSON.stringify({ theme: "light" }));
    },
  });
  try {
    await app.sleep(20);
    assert.equal(app.w.document.documentElement.dataset.theme, "light");
    assert.equal(app.w.eval("cfg.theme"), "light");
    assert.equal(app.w.eval("activeProvider().name"), "Provider 1");
  } finally {
    app.w.close();
  }
});

test("mode Auto mengikuti perubahan tema sistem HP secara langsung", async () => {
  let mm;
  const app = bootApp({
    beforeParse(w) {
      mm = stubMatchMedia(w, true);
    },
  });
  try {
    await app.sleep(20);
    const { w, d, $, click } = app;
    assert.equal(w.eval("cfg.theme"), "auto");
    assert.equal(d.documentElement.dataset.theme, "light");
    click("#btnSettings");
    assert.match($("#themeHint").textContent, /sekarang: terang/);

    mm.fire(false); // HP ganti ke gelap
    assert.equal(d.documentElement.dataset.theme, "dark");
    assert.match($("#themeHint").textContent, /sekarang: gelap/);

    mm.fire(true);
    assert.equal(d.documentElement.dataset.theme, "light");

    // Kalau user memilih Gelap manual, perubahan sistem tidak boleh menimpa
    click('#themeSeg button[data-theme-choice="dark"]');
    mm.fire(true);
    assert.equal(d.documentElement.dataset.theme, "dark");
    assert.equal(w.eval("cfg.theme"), "dark");
  } finally {
    app.w.close();
  }
});

test("nilai tema lama/tidak valid dimigrasi ke auto dan disimpan", async () => {
  const app = bootApp({
    beforeParse(w) {
      stubMatchMedia(w, false);
      w.localStorage.setItem(
        "aipocket.config.v1",
        JSON.stringify({ theme: "neon", baseUrl: "http://127.0.0.1:9/v1", apiKey: "sk-x" })
      );
    },
  });
  try {
    await app.sleep(20);
    assert.equal(app.w.eval("cfg.theme"), "auto");
    assert.equal(app.w.document.documentElement.dataset.theme, "dark");
    const stored = JSON.parse(app.w.localStorage.getItem("aipocket.config.v1"));
    assert.equal(stored.theme, "auto");
    assert.equal(stored.providers[0].apiKey, "sk-x");
  } finally {
    app.w.close();
  }
});

test("palet gelap & terang punya token yang sama; warna hardcoded tidak tersisa di komponen", () => {
  const base = fs.readFileSync(path.join(ROOT, "assets/css/base.css"), "utf8");
  const dark = base.slice(base.indexOf(":root {"), base.indexOf("/* Tema terang"));
  const light = base.slice(base.indexOf(':root[data-theme="light"] {'));
  const names = (css) =>
    new Set(
      [...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]).filter((n) => n !== "--sa-b")
    );
  const dn = names(dark);
  const ln = names(light);
  assert.ok(dn.size > 25, "token gelap kurang lengkap: " + dn.size);
  assert.deepEqual([...dn].sort(), [...ln].sort());

  const others = ["chat.css", "components.css", "layout.css", "math.css"]
    .map((f) => fs.readFileSync(path.join(ROOT, "assets/css", f), "utf8"))
    .join("\n");
  for (const hex of [
    "#0b0e13",
    "#10141b",
    "#12161d",
    "#232a36",
    "#8ab4ff",
    "#cfd6e2",
    "#c7d0de",
    "#b7c0cf",
    "#3a1d21",
    "#16322a",
    "#ffc9c9",
    "#c6f3de",
    "#e8ecf3",
  ]) {
    assert.equal(others.includes(hex), false, "warna gelap hardcoded masih ada: " + hex);
  }
});
