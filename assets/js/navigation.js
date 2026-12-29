"use strict";

/* ════════════════════════════════════════════════════════════
   TABS
   ════════════════════════════════════════════════════════════ */
function updateTopTitle() {
  if ($("#viewImg").classList.contains("on")) {
    $("#topTitle").textContent = "Bikin Gambar";
    return;
  }
  if ($("#viewRapat").classList.contains("on")) {
    $("#topTitle").textContent = "Rapat";
    return;
  }
  const s = curSession();
  const t = s && s.title && s.title !== "Sesi baru" ? s.title : "Chat Baru";
  $("#topTitle").textContent = t;
}

function switchTab(tab) {
  if (tab === "img" && !cfg.imgEnabled) tab = "chat";
  if (tab === "rapat" && !cfg.rapatEnabled) tab = "chat";
  document
    .querySelectorAll("nav button")
    .forEach((b) => b.classList.toggle("on", b.dataset.tab === tab));
  $("#viewChat").classList.toggle("on", tab === "chat");
  $("#viewImg").classList.toggle("on", tab === "img");
  $("#viewRapat").classList.toggle("on", tab === "rapat");
  $("#btnDrawer").style.display = tab === "chat" ? "" : "none";
  updateTopTitle();
}

/* Tab Bikin Gambar cuma muncul kalau toggle di Pengaturan aktif */
function applyFeatureFlags() {
  document.body.classList.toggle("noimg", !cfg.imgEnabled);
  document.body.classList.toggle("norapat", !cfg.rapatEnabled);
  if (!cfg.rapatEnabled && $("#viewRapat").classList.contains("on")) switchTab("chat");
  const hint = $("#imgFlagHint");
  if (hint)
    hint.textContent = cfg.imgEnabled
      ? "Tab Bikin Gambar aktif di navigasi bawah."
      : "Tab Bikin Gambar sedang tersembunyi.";
  if (!cfg.imgEnabled && $("#viewImg").classList.contains("on")) switchTab("chat");
  if (cfg.imgEnabled) {
    const active = document.querySelector("nav button.on");
    if (!active) switchTab("chat");
  }
}
document
  .querySelectorAll("nav button")
  .forEach((b) => b.addEventListener("click", () => switchTab(b.dataset.tab)));
