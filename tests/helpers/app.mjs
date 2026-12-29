import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM, VirtualConsole } from "jsdom";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * Baca index.html lalu inline semua stylesheet & script lokal supaya jsdom
 * bisa boot aplikasi tanpa request jaringan dan tanpa dukungan ES module.
 */
export function buildInlineHtml() {
  let html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  html = html.replace(
    /<link[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/g,
    (_m, href) =>
      `<style data-src="${href}">${fs.readFileSync(path.join(ROOT, href), "utf8")}</style>`
  );
  html = html.replace(
    /<script[^>]*src=["']([^"']+)["'][^>]*><\/script>/g,
    (_m, src) =>
      `<script data-src="${src}">${fs.readFileSync(path.join(ROOT, src), "utf8")}</script>`
  );
  return html;
}

const DEFAULT_FETCH = async () => ({
  ok: false,
  status: 404,
  json: async () => ({}),
  text: async () => "not mocked",
});

export function bootApp({ fetch, beforeParse } = {}) {
  const errs = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => {
    if (!/Not implemented/i.test(e.message || "")) errs.push(e.message);
  });
  const dom = new JSDOM(buildInlineHtml(), {
    url: "http://localhost/",
    runScripts: "dangerously",
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(w) {
      w.fetch = fetch || DEFAULT_FETCH;
      w.URL.createObjectURL = () => "blob:test/1";
      w.URL.revokeObjectURL = () => {};
      if (beforeParse) beforeParse(w);
    },
  });
  const w = dom.window;
  const d = w.document;
  const $ = (sel) => d.querySelector(sel);
  const sleep = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  const click = (sel) => $(sel).dispatchEvent(new w.MouseEvent("click", { bubbles: true }));
  const setVal = (sel, v) => {
    const n = $(sel);
    n.value = v;
    n.dispatchEvent(new w.Event("input", { bubbles: true }));
    n.dispatchEvent(new w.Event("change", { bubbles: true }));
  };
  const setChecked = (sel, on) => {
    const n = $(sel);
    n.checked = on;
    n.dispatchEvent(new w.Event("change", { bubbles: true }));
  };
  const toastTxt = () => ($("#toast").classList.contains("on") ? $("#toast .t").textContent : "");
  return { dom, w, d, $, errs, sleep, click, setVal, setChecked, toastTxt };
}
