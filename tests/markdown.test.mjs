import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { bootApp } from "./helpers/app.mjs";

let app;

before(async () => {
  app = bootApp();
  await app.sleep(20);
});

after(() => app.w.close());

/** Render markdown lewat renderMD lalu parse hasilnya sebagai DOM. */
function frag(src) {
  const holder = app.d.createElement("div");
  holder.innerHTML = app.w.renderMD(src);
  return holder;
}

test("markdown dasar: heading, emphasis, list, code, quote, link", () => {
  const d = frag(
    [
      "# Satu",
      "## Dua",
      "",
      "Teks **tebal** dan *miring* dan ~~coret~~.",
      "",
      "- a",
      "- b",
      "  1. b1",
      "",
      "> kutipan",
      "",
      "```js",
      "const x = 1;",
      "```",
      "",
      "---",
      "",
      "[contoh](https://example.com)",
    ].join("\n")
  );
  assert.equal(d.querySelectorAll("h3,h4").length, 2);
  assert.ok(d.querySelector("strong"));
  assert.ok(d.querySelector("em"));
  assert.ok(d.querySelector("del"));
  assert.ok(d.querySelector("ul li"));
  assert.ok(d.querySelector("ol li"));
  assert.ok(d.querySelector("blockquote"));
  assert.ok(d.querySelector("pre code"));
  assert.ok(d.querySelector("hr"));
  const a = d.querySelector("a");
  assert.equal(a.getAttribute("href"), "https://example.com");
  assert.match(a.getAttribute("rel") || "", /noopener/);
});

test("blok think jadi details dan tag aslinya tidak bocor", () => {
  const src = "\u003cthink\u003eMenimbang A dan B.\n\n\u003c/think\u003e\n\nJawaban **final**.";
  const d = frag(src);
  const det = d.querySelector("details.think");
  assert.ok(det);
  assert.equal(det.querySelector("summary").textContent.trim().length > 0, true);
  assert.ok(det.querySelector(".mdp"));
  assert.equal(d.textContent.includes("\u003cthink\u003e"), false);
  assert.equal(d.textContent.includes("\u003c/think\u003e"), false);
});

test("tabel GFM dengan rumus & kimia di dalam sel", () => {
  const d = frag(
    [
      "| Zat | Rumus |",
      "| --- | --- |",
      "| Kalium nitrat | \\(KNO_3\\) |",
      "| Asam sulfat | \\(H_2SO_4\\) |",
    ].join("\n")
  );
  const table = d.querySelector("table.mdtbl");
  assert.ok(table);
  assert.equal(table.querySelectorAll("tbody tr").length, 2);
  assert.ok(d.querySelector(".math, sub, sup"));
  assert.match(d.textContent, /KNO3/);
});

test("LaTeX: inline, display, frac, sqrt, matrix, aligned, cases", () => {
  const src = [
    "Inline \\(x^2 + \\frac{a}{b}\\) dan \\(\\sqrt{2}\\).",
    "",
    "$$\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}$$",
    "",
    "$$\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}$$",
    "",
    "$$\\begin{aligned} x &= 1 \\\\ y &= 2 \\end{aligned}$$",
    "",
    "$$f(x) = \\begin{cases} x^2 & x \\ge 0 \\\\ -x & x < 0 \\end{cases}$$",
  ].join("\n");
  const d = frag(src);
  assert.ok(d.querySelectorAll(".math").length >= 5);
  assert.ok(d.querySelector(".frc .fnum"));
  assert.ok(d.querySelector(".frc .fden"));
  assert.ok(d.querySelector(".sqt"));
  assert.ok(d.querySelector(".mtable"));
  assert.ok(d.querySelector(".mrow"));
  assert.ok(d.querySelector(".malign"));
  assert.ok(d.querySelector(".mdel"));
  assert.equal(d.textContent.includes("\\frac"), false);
  assert.equal(d.textContent.includes("\\begin"), false);
  assert.equal(d.textContent.includes("\\sqrt"), false);
});

test("rumus lintas baris & delimiter ganda tetap dirender", () => {
  const d = frag("Nilai \\(a +\nb\\) selesai.\n\n\\(x^2\\)");
  assert.ok(d.querySelectorAll(".math").length >= 2);
  assert.equal(d.textContent.includes("\\("), false);
});

test("kimia: \\ce{...} termasuk kurung bersarang", () => {
  const d = frag("Reaksi \\ce{2H2 + O2 -> 2H2O} dan ion \\ce{SO4^{2-}} serta \\ce{H2SO4}.");
  assert.ok(d.querySelectorAll("sub").length >= 2);
  assert.ok(d.querySelectorAll("sup").length >= 1);
  assert.equal(d.textContent.includes("\\ce"), false);
});

test("HTML dari model di-escape (tidak ada elemen injeksi)", () => {
  const d = frag(
    '<img src=x onerror=alert(1)> <script>alert(2)</script> <iframe src="https://evil"></iframe> **aman**'
  );
  assert.equal(d.querySelectorAll("img,script,iframe").length, 0);
  assert.match(d.textContent, /<img src=x/);
  assert.ok(d.querySelector("strong"));
});
