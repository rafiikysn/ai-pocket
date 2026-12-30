"use strict";

/* ════════════════════════════════════════════════════════════
   TABS
   ════════════════════════════════════════════════════════════ */
function updateTopTitle() {
  let title = "";
  if ($("#viewImg").classList.contains("on")) {
    title = "Bikin Gambar";
  } else if ($("#viewRapat").classList.contains("on")) {
    title = "Rapat";
  } else {
    const s = curSession();
    title = s && s.title && s.title !== "Sesi baru" ? s.title : "Chat Baru";
  }
  const el = $("#topTitle");
  if (el) el.textContent = title;
  if (typeof renderDrawer === "function") renderDrawer();
}

function switchTab(tab) {
  document.body.dataset.tab = tab;
  document
    .querySelectorAll("nav button[data-tab]")
    .forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
  document
    .querySelectorAll("[data-drawer-tab]")
    .forEach((b) => b.classList.toggle("on", b.dataset.drawerTab === tab));
  $("#viewChat").classList.toggle("on", tab === "chat");
  $("#viewImg").classList.toggle("on", tab === "img");
  $("#viewRapat").classList.toggle("on", tab === "rapat");
  updateTopTitle();
  if (tab === "rapat" && typeof renderRapatPickLabel === "function") renderRapatPickLabel();
  if (tab === "img" && typeof renderImgGreeting === "function") renderImgGreeting();
  if (tab === "rapat" && typeof renderRapatGreeting === "function") renderRapatGreeting();
}

document
  .querySelectorAll("nav button[data-tab]")
  .forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
document.querySelectorAll("[data-drawer-tab]").forEach((b) =>
  b.addEventListener("click", () => {
    switchTab(b.dataset.drawerTab);
    if (typeof closeDrawer === "function") closeDrawer();
  })
);
