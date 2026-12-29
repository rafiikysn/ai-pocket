"use strict";

/* ════════════════════════════════════════════════════════════
   HELPERS
   ════════════════════════════════════════════════════════════ */
const $ = (s) => document.querySelector(s);
const el = (tag, cls, txt) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (txt != null) n.textContent = txt;
  return n;
};

let toastTimer = null;
function toast(msg, kind) {
  const box = $("#toast"),
    t = box.querySelector(".t");
  t.className = "t " + (kind === "ok" ? "ok" : "err");
  t.textContent = msg;
  box.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.remove("on"), kind === "ok" ? 2500 : 7000);
}

/* Escape HTML — dipakai renderer markdown & komponen lain */
function esc(s) {
  return String(s).replace(
    /[&<>"]/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]
  );
}
