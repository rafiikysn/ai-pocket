"use strict";

/* Picker modern untuk semua <select>: bottom sheet di HP, popover di desktop.
   Select asli tetap dipakai sebagai sumber opsi/nilai (dan untuk tes), tapi
   interaksi pointer diambil alih tombol overlay supaya popup native tidak muncul. */

let pickerEl = null;
let pickerList = null;
let pickerTitle = null;
let pickerSelect = null;
let pickerBtn = null;
let pickerOpener = null;

function pickerLabel(select) {
  const aria = (select.getAttribute("aria-label") || "").trim();
  if (aria) return aria;
  let node = select.parentElement;
  for (let i = 0; i < 4 && node; i++, node = node.parentElement) {
    const lbl = node.querySelector(".lbl, .pill-label");
    if (lbl) {
      const text = lbl.textContent.trim();
      if (text && text.length <= 80) return text;
    }
  }
  return "Pilih opsi";
}

function pickerBuild() {
  if (pickerEl) return;
  pickerEl = document.createElement("div");
  pickerEl.className = "picker";
  pickerEl.id = "picker";
  pickerEl.innerHTML =
    '<div class="picker-back" data-picker-close></div>' +
    '<div class="picker-panel" role="dialog" aria-modal="true" aria-labelledby="pickerTitle" tabindex="-1">' +
    '<span class="picker-handle" aria-hidden="true"></span>' +
    '<div class="picker-head">' +
    '<span class="picker-title" id="pickerTitle">Pilih</span>' +
    '<button class="picker-x" type="button" data-picker-close aria-label="Tutup">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z"/></svg>' +
    "</button>" +
    "</div>" +
    '<div class="picker-list" role="listbox" id="pickerList"></div>' +
    "</div>";
  document.body.appendChild(pickerEl);
  pickerList = pickerEl.querySelector("#pickerList");
  pickerTitle = pickerEl.querySelector("#pickerTitle");
  pickerEl
    .querySelectorAll("[data-picker-close]")
    .forEach((el) => el.addEventListener("click", () => pickerClose(true)));
  document.addEventListener("keydown", (e) => {
    if (!pickerEl.classList.contains("on")) return;
    if (e.key === "Escape") {
      e.preventDefault();
      pickerClose(true);
    }
  });
  window.addEventListener("resize", () => {
    if (pickerEl.classList.contains("on")) pickerClose();
  });
}

function pickerPosition(btn) {
  const panel = pickerEl.querySelector(".picker-panel");
  const desktop =
    typeof window.matchMedia === "function" && window.matchMedia("(min-width: 700px)").matches;
  if (desktop) {
    const r = btn.getBoundingClientRect();
    const w = Math.max(250, Math.min(360, Math.max(r.width, 270)));
    const centered = btn.closest(".tb-model-wrap");
    const anchor = centered ? r.left + r.width / 2 - w / 2 : r.left;
    const left = Math.min(Math.max(12, anchor), window.innerWidth - w - 12);
    let top = r.bottom + 8;
    const rows = pickerList.children.length;
    const estH = Math.min(360, 58 + rows * 54);
    if (top + estH > window.innerHeight - 12) {
      top = Math.max(12, r.top - estH - 8);
    }
    panel.style.width = w + "px";
    panel.style.left = left + "px";
    panel.style.top = top + "px";
  } else {
    panel.style.removeProperty("width");
    panel.style.removeProperty("left");
    panel.style.removeProperty("top");
  }
}

function pickerOpen(select, btn) {
  pickerBuild();
  if (pickerEl.classList.contains("on")) pickerClose();
  pickerSelect = select;
  pickerBtn = btn;
  pickerOpener = document.activeElement;
  pickerTitle.textContent = pickerLabel(select);
  pickerList.innerHTML = "";
  const idx = select.selectedIndex;
  Array.from(select.options).forEach((opt, i) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "picker-opt" + (i === idx ? " on" : "");
    b.setAttribute("role", "option");
    b.setAttribute("aria-selected", i === idx ? "true" : "false");
    const txt = document.createElement("span");
    txt.className = "opt-txt";
    txt.textContent = opt.textContent.trim();
    b.appendChild(txt);
    const chk = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    chk.setAttribute("viewBox", "0 0 24 24");
    chk.setAttribute("aria-hidden", "true");
    chk.setAttribute("class", "picker-check");
    const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", "M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z");
    chk.appendChild(p);
    b.appendChild(chk);
    b.addEventListener("click", () => pickerChoose(opt.value));
    pickerList.appendChild(b);
  });
  btn.setAttribute("aria-expanded", "true");
  const tbWrap = btn.closest(".tb-model-wrap");
  if (tbWrap) tbWrap.classList.add("tb-open");
  pickerEl.classList.add("on");
  pickerPosition(btn);
  const active = pickerList.querySelector(".picker-opt.on") || pickerList.firstElementChild;
  if (active) active.focus({ preventScroll: true });
}

function pickerClose(restoreFocus) {
  if (!pickerEl || !pickerEl.classList.contains("on")) return;
  pickerEl.classList.remove("on");
  if (pickerBtn) pickerBtn.setAttribute("aria-expanded", "false");
  document
    .querySelectorAll(".tb-model-wrap.tb-open")
    .forEach((el) => el.classList.remove("tb-open"));
  const opener = pickerOpener;
  pickerSelect = null;
  pickerBtn = null;
  pickerOpener = null;
  if (restoreFocus && opener && typeof opener.focus === "function") {
    opener.focus({ preventScroll: true });
  }
}

function pickerChoose(value) {
  const select = pickerSelect;
  if (!select) return;
  const changed = select.value !== value;
  select.value = value;
  pickerClose(true);
  if (changed) select.dispatchEvent(new Event("change", { bubbles: true }));
}

function enhanceSelect(select) {
  if (select.dataset.csel || select.classList.contains("sr-only")) return;
  select.dataset.csel = "1";
  const wrap = document.createElement("span");
  wrap.className = "csel";
  select.parentNode.insertBefore(wrap, select);
  wrap.appendChild(select);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "csel-btn";
  btn.setAttribute("aria-label", pickerLabel(select));
  btn.setAttribute("aria-haspopup", "listbox");
  btn.setAttribute("aria-expanded", "false");
  if (select.id !== "chatModel") {
    btn.innerHTML =
      '<span class="csel-chev" aria-hidden="true">' +
      '<svg viewBox="0 0 24 24"><path d="M7.41 8.59 12 13.17l4.59-4.58L18 10l-6 6-6-6z"/></svg>' +
      "</span>";
  }
  wrap.appendChild(btn);
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");
  btn.addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    pickerOpen(select, btn);
  });
}

document.querySelectorAll("select").forEach(enhanceSelect);
